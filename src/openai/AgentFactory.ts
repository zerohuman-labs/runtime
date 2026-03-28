// ─── Agent Factory ──────────────────────────────────────────────────────────
// Creates OpenAI Agents SDK-compatible agent definitions from resolved profiles.
// Maps ZeroHuman profiles → agents, capabilities → tools, delegation → handoffs.

import type OpenAI from 'openai';
import type { ResolvedProfile, Catalog } from '../types/protocol.js';
import type { RuntimeTool } from './ToolFactory.js';
import { assembleInstructions } from '../resolver/InstructionAssembler.js';

/** A fully constructed agent ready for execution */
export interface RuntimeAgent {
  name: string;
  profileName: string;
  role: string;
  instructions: string;
  instructionSources: Array<{ type: string; name: string; contribution: string }>;
  tools: RuntimeTool[];
  model: string;
  handoffTargets: string[];
  profile: ResolvedProfile;
}

/** Map of agent name to RuntimeAgent */
export type AgentGraph = Map<string, RuntimeAgent>;

/** Create a single agent from a resolved profile */
export function createAgent(
  profile: ResolvedProfile,
  tools: RuntimeTool[],
  defaultModel: string,
  taskContext?: string,
): RuntimeAgent {
  const assembled = assembleInstructions(profile, taskContext);
  const model = profile.definition.model?.default || defaultModel;

  return {
    name: profile.definition.name,
    profileName: profile.definition.name,
    role: profile.definition.role,
    instructions: assembled.text,
    instructionSources: assembled.sources,
    tools,
    model,
    handoffTargets: profile.handoffTargets,
    profile,
  };
}

/** Build an agent graph from the catalog for a starting profile */
export function buildAgentGraph(
  startProfileName: string,
  catalog: Catalog,
  allTools: Map<string, RuntimeTool[]>,
  defaultModel: string,
): AgentGraph {
  const graph: AgentGraph = new Map();
  const visited = new Set<string>();

  function visit(profileName: string) {
    if (visited.has(profileName)) return;
    visited.add(profileName);

    const profile = catalog.profiles.get(profileName);
    if (!profile) return;

    const profileTools = allTools.get(profileName) || [];
    const agent = createAgent(profile, profileTools, defaultModel);
    graph.set(profileName, agent);

    // Recursively visit handoff targets
    for (const target of profile.handoffTargets) {
      visit(target);
    }
  }

  visit(startProfileName);
  return graph;
}

/** Build OpenAI API tool definitions from runtime tools */
export function buildOpenAITools(
  tools: RuntimeTool[],
): OpenAI.ChatCompletionTool[] {
  return tools.map(tool => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters as Record<string, unknown>,
    },
  }));
}

/** Build OpenAI API tool definitions for handoffs */
export function buildHandoffTools(
  handoffTargets: string[],
  agentGraph: AgentGraph,
): OpenAI.ChatCompletionTool[] {
  return handoffTargets
    .filter(target => agentGraph.has(target))
    .map(target => {
      const targetAgent = agentGraph.get(target)!;
      return {
        type: 'function' as const,
        function: {
          name: `handoff_to_${target}`,
          description: `Hand off the current task to ${targetAgent.role} (${target}). Use this when the task requires capabilities outside your primary scope.`,
          parameters: {
            type: 'object',
            properties: {
              reason: {
                type: 'string',
                description: 'Why this handoff is needed',
              },
              context: {
                type: 'string',
                description: 'Additional context for the target agent',
              },
            },
            required: ['reason'],
          },
        },
      };
    });
}
