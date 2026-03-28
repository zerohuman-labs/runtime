// ─── Tool Factory ───────────────────────────────────────────────────────────
// Converts ZeroHuman tool definitions into OpenAI Agents SDK function tools.

import type { ResolvedTool } from '../types/protocol.js';
import type { PolicyEngine } from '../execution/PolicyEngine.js';
import type { ApprovalGate } from '../execution/ApprovalGate.js';
import type { EventBus } from '../execution/EventBus.js';

/** Represents a runtime tool callable by the agent */
export interface RuntimeTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
  definition: ResolvedTool;
}

/** Create runtime tools from resolved tool definitions */
export function createRuntimeTools(
  tools: ResolvedTool[],
  policyEngine: PolicyEngine,
  approvalGate: ApprovalGate,
  events: EventBus,
): RuntimeTool[] {
  return tools.map(tool => createRuntimeTool(tool, policyEngine, approvalGate, events));
}

function createRuntimeTool(
  resolved: ResolvedTool,
  policyEngine: PolicyEngine,
  approvalGate: ApprovalGate,
  events: EventBus,
): RuntimeTool {
  const def = resolved.definition;

  // Build JSON Schema parameters from tool interface
  const parameters = def.interface?.input_schema || {
    type: 'object',
    properties: {
      operation: { type: 'string', description: 'The operation to perform' },
      payload: { type: 'object', description: 'Operation parameters' },
    },
    required: ['operation'],
  };

  return {
    name: def.name,
    description: def.description,
    parameters,
    definition: resolved,
    execute: async (input: Record<string, unknown>) => {
      const operation = input.operation as string | undefined;

      events.emit('tool.called', {
        tool: def.name,
        operation,
        input: sanitizeInput(input),
      });

      // Policy check
      const decision = policyEngine.checkToolCall(def.name, operation);

      if (!decision.allowed) {
        events.emit('tool.blocked', {
          tool: def.name,
          operation,
          reason: decision.reason,
        });
        return {
          ok: false,
          error: `Tool call blocked: ${decision.reason}`,
        };
      }

      // Approval gate
      if (decision.requiresApproval || def.approval?.required) {
        const approvalResult = await approvalGate.requestApproval({
          tool: def.name,
          operation,
          reason: decision.reason,
          policy: decision.policy,
          input: sanitizeInput(input),
        });

        if (!approvalResult.approved) {
          events.emit('approval.denied', {
            tool: def.name,
            operation,
            approvedBy: approvalResult.approvedBy,
          });
          return {
            ok: false,
            error: 'Tool call denied by approval gate.',
          };
        }

        events.emit('approval.granted', {
          tool: def.name,
          operation,
          approvedBy: approvalResult.approvedBy,
        });
      }

      // Execute tool (simulated — in production this would call real APIs)
      try {
        const result = await executeToolCall(def, input);
        events.emit('tool.completed', {
          tool: def.name,
          operation,
          ok: true,
        });
        return result;
      } catch (err) {
        events.emit('tool.failed', {
          tool: def.name,
          operation,
          error: err instanceof Error ? err.message : String(err),
        });
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  };
}

/** Execute a tool call — dispatches based on transport type */
async function executeToolCall(
  def: import('../types/protocol.js').ToolDefinition,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const operation = input.operation as string;
  const payload = input.payload as Record<string, unknown> | undefined;

  // For HTTP transport tools, we'd make actual API calls here.
  // For now, return a structured simulation response.
  // In production, this would be replaced with real HTTP/CLI/container transport.
  return {
    ok: true,
    result: {
      tool: def.name,
      operation,
      transport: def.transport || 'simulated',
      message: `Executed ${operation} on ${def.name}`,
      payload_received: payload || {},
      simulated: true,
      timestamp: new Date().toISOString(),
    },
  };
}

/** Remove sensitive data from tool input for logging */
function sanitizeInput(input: Record<string, unknown>): Record<string, unknown> {
  const sanitized = { ...input };
  const sensitiveKeys = ['password', 'token', 'secret', 'api_key', 'authorization'];
  for (const key of Object.keys(sanitized)) {
    if (sensitiveKeys.some(s => key.toLowerCase().includes(s))) {
      sanitized[key] = '[REDACTED]';
    }
  }
  return sanitized;
}
