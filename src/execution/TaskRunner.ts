// ─── Task Runner ────────────────────────────────────────────────────────────
// Executes tasks against resolved agent graphs using the OpenAI API.
// Handles the complete run loop: tool calls, handoffs, artifacts, tracing.

import { randomUUID } from 'node:crypto';
import OpenAI from 'openai';
import type {
  TaskInput,
  TaskResult,
  Catalog,
  RuntimeConfig,
} from '../types/protocol.js';
import { EventBus } from './EventBus.js';
import { PolicyEngine } from './PolicyEngine.js';
import { ApprovalGate } from './ApprovalGate.js';
import { ArtifactEmitter } from './ArtifactEmitter.js';
import {
  createRuntimeTools,
  type RuntimeTool,
} from '../openai/ToolFactory.js';
import {
  buildAgentGraph,
  buildOpenAITools,
  buildHandoffTools,
  type AgentGraph,
  type RuntimeAgent,
} from '../openai/AgentFactory.js';

export class TaskRunner {
  private openai: OpenAI | null = null;
  private events: EventBus;
  private policyEngine: PolicyEngine;
  private approvalGate: ApprovalGate;
  private config: RuntimeConfig;

  constructor(config: RuntimeConfig, events: EventBus) {
    this.config = config;
    this.events = events;
    this.policyEngine = new PolicyEngine(events);
    this.approvalGate = new ApprovalGate(config.approvalMode || 'interactive');
  }

  private getOpenAI(): OpenAI {
    if (!this.openai) {
      this.openai = new OpenAI({
        apiKey: this.config.apiKey || process.env.OPENAI_API_KEY,
      });
    }
    return this.openai;
  }

  /** Execute a task against the catalog */
  async run(task: TaskInput, catalog: Catalog): Promise<TaskResult> {
    const startTime = Date.now();
    const traceId = `trace_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const artifactEmitter = new ArtifactEmitter(this.events, traceId);

    this.events.emit('task.started', {
      traceId,
      profile: task.profile,
      input: task.input.slice(0, 200),
    });

    // Resolve the starting profile
    let profile = catalog.profiles.get(task.profile);
    if (!profile) {
      // Try by definition name
      for (const [, p] of catalog.profiles) {
        if (p.definition.name === task.profile) {
          profile = p;
          break;
        }
      }
    }
    if (!profile) {
      const available = [...catalog.profiles.keys()].join(', ');
      throw new Error(`Profile "${task.profile}" not found in catalog. Available: ${available}`);
    }

    // Load policies for this profile
    this.policyEngine.loadFromProfile(profile);

    // Build tools for all profiles in the graph
    const allProfileTools = new Map<string, RuntimeTool[]>();
    const visitedProfiles = new Set<string>();

    const collectTools = (profileName: string) => {
      if (visitedProfiles.has(profileName)) return;
      visitedProfiles.add(profileName);

      const p = catalog.profiles.get(profileName);
      if (!p) return;

      const tools: import('../types/protocol.js').ResolvedTool[] = [];
      for (const cap of p.capabilities) {
        tools.push(...cap.tools);
      }

      allProfileTools.set(
        profileName,
        createRuntimeTools(tools, this.policyEngine, this.approvalGate, this.events),
      );

      // Recurse into handoff targets
      for (const target of p.handoffTargets) {
        collectTools(target);
      }
    };
    collectTools(task.profile);

    // Build the agent graph
    const model = task.model || this.config.model || 'gpt-4o';
    const agentGraph = buildAgentGraph(task.profile, catalog, allProfileTools, model);

    this.events.emit('profile.activated', {
      profile: task.profile,
      agentCount: agentGraph.size,
      profiles: [...agentGraph.keys()],
    });

    // Run the agent loop
    const toolCallLog: TaskResult['toolCalls'] = [];
    const handoffLog: TaskResult['handoffs'] = [];

    let currentAgentName = task.profile;
    let finalOutput = '';
    const maxTurns = this.config.maxTurns || 20;

    // Build conversation messages
    const messages: OpenAI.ChatCompletionMessageParam[] = [
      { role: 'user', content: task.input },
    ];

    if (task.context) {
      messages.unshift({
        role: 'system',
        content: `Additional context: ${JSON.stringify(task.context)}`,
      });
    }

    for (let turn = 0; turn < maxTurns; turn++) {
      const currentAgent = agentGraph.get(currentAgentName);
      if (!currentAgent) break;

      // Build tools list: protocol tools + handoff tools
      const openaiTools = [
        ...buildOpenAITools(currentAgent.tools),
        ...buildHandoffTools(currentAgent.handoffTargets, agentGraph),
      ];

      // Prepare completion request
      const systemMessage: OpenAI.ChatCompletionMessageParam = {
        role: 'system',
        content: currentAgent.instructions,
      };

      try {
        const completion = await this.getOpenAI().chat.completions.create({
          model: currentAgent.model,
          messages: [systemMessage, ...messages],
          tools: openaiTools.length > 0 ? openaiTools : undefined,
          max_tokens: task.maxTokens || this.config.maxTurns ? undefined : 4096,
        });

        const choice = completion.choices[0];
        if (!choice) break;

        const assistantMessage = choice.message;

        // Add assistant message to conversation
        messages.push(assistantMessage);

        // Handle tool calls
        if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
          for (const toolCall of assistantMessage.tool_calls) {
            const fnName = toolCall.function.name;
            let args: Record<string, unknown>;
            try {
              args = JSON.parse(toolCall.function.arguments);
            } catch {
              args = {};
            }

            // Check if this is a handoff
            if (fnName.startsWith('handoff_to_')) {
              const targetProfile = fnName.replace('handoff_to_', '');
              const reason = (args.reason as string) || 'Delegation';

              this.events.emit('handoff.started', {
                from: currentAgentName,
                to: targetProfile,
                reason,
              });

              handoffLog.push({
                from: currentAgentName,
                to: targetProfile,
                reason,
                timestamp: new Date().toISOString(),
              });

              // Switch to the target agent
              currentAgentName = targetProfile;

              // Add handoff context to messages
              messages.push({
                role: 'tool',
                tool_call_id: toolCall.id,
                content: JSON.stringify({
                  ok: true,
                  message: `Handed off to ${targetProfile}. Context: ${args.context || reason}`,
                }),
              });

              this.events.emit('handoff.completed', {
                from: handoffLog[handoffLog.length - 1].from,
                to: targetProfile,
              });

              continue;
            }

            // Execute the tool
            const runtimeTool = currentAgent.tools.find(t => t.name === fnName);
            let result: Record<string, unknown>;

            if (runtimeTool) {
              result = await runtimeTool.execute(args);
              toolCallLog.push({
                tool: fnName,
                input: args,
                output: result,
                approved: (result as Record<string, unknown>).ok !== false,
                timestamp: new Date().toISOString(),
              });
            } else {
              result = { ok: false, error: `Unknown tool: ${fnName}` };
            }

            messages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              content: JSON.stringify(result),
            });
          }
          continue; // Next turn to process results
        }

        // No tool calls — this is the final response
        finalOutput = assistantMessage.content || '';
        break;
      } catch (err) {
        this.events.emit('task.failed', {
          profile: currentAgentName,
          error: err instanceof Error ? err.message : String(err),
          turn,
        });
        throw err;
      }
    }

    // Extract artifacts from the output
    const expectedArtifactTypes: string[] = [];
    const currentProfile = catalog.profiles.get(task.profile);
    if (currentProfile) {
      for (const cap of currentProfile.capabilities) {
        if (cap.definition.artefacts?.emits) {
          for (const a of cap.definition.artefacts.emits) {
            expectedArtifactTypes.push(a.type);
          }
        }
      }
    }

    if (finalOutput && expectedArtifactTypes.length > 0) {
      artifactEmitter.extractFromOutput(
        finalOutput,
        task.profile,
        expectedArtifactTypes,
        task.profile,
      );
    }

    const duration = Date.now() - startTime;

    this.events.emit('task.completed', {
      traceId,
      profile: task.profile,
      duration,
      toolCalls: toolCallLog.length,
      handoffs: handoffLog.length,
      artifacts: artifactEmitter.getAll().length,
    });

    return {
      finalOutput,
      artifacts: artifactEmitter.getAll(),
      traceId,
      events: this.events.getLog(),
      profileUsed: task.profile,
      toolCalls: toolCallLog,
      handoffs: handoffLog,
      duration,
    };
  }
}
