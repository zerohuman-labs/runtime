// ─── Policy Engine ──────────────────────────────────────────────────────────
// Enforces tool controls, data sensitivity, network policy, and approval gates
// based on ZeroHuman policy definitions.

import type { PolicyDefinition, ResolvedProfile } from '../types/protocol.js';
import type { EventBus } from './EventBus.js';

export interface PolicyDecision {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
  policy?: string;
}

export class PolicyEngine {
  private policies: PolicyDefinition[] = [];

  constructor(private events: EventBus) {}

  /** Load policies from a resolved profile */
  loadFromProfile(profile: ResolvedProfile): void {
    this.policies = [];
    for (const cap of profile.capabilities) {
      for (const policy of cap.policies) {
        this.policies.push(policy);
      }
    }
  }

  /** Check if a tool call is allowed under current policies */
  checkToolCall(toolName: string, operation?: string): PolicyDecision {
    // Default: allowed, no approval needed
    let decision: PolicyDecision = {
      allowed: true,
      requiresApproval: false,
      reason: 'No policy constraints apply.',
    };

    for (const policy of this.policies) {
      if (!policy.tool_controls) continue;

      // Check default approval requirement
      if (policy.tool_controls.default_needs_approval) {
        decision.requiresApproval = true;
        decision.reason = `Policy "${policy.name}" requires approval for all tool calls by default.`;
        decision.policy = `${policy.name}@${policy.version}`;
      }

      // Check explicit allow rules
      if (policy.tool_controls.allow) {
        for (const rule of policy.tool_controls.allow) {
          if (rule.tool === toolName) {
            if (!operation || rule.operations.includes(operation)) {
              decision.allowed = true;
              decision.reason = `Explicitly allowed by policy "${policy.name}".`;
              decision.policy = `${policy.name}@${policy.version}`;
            }
          }
        }
      }

      // Check explicit deny rules ("most restrictive wins")
      if (policy.tool_controls.deny) {
        for (const rule of policy.tool_controls.deny) {
          if (rule.tool === toolName) {
            if (!operation || rule.operations.includes(operation)) {
              const hasGate = rule.unless && (rule.unless as Record<string, boolean>).human_gate;
              if (hasGate) {
                decision.requiresApproval = true;
                decision.reason = `Policy "${policy.name}" denies this operation unless human-approved.`;
              } else {
                decision.allowed = false;
                decision.requiresApproval = false;
                decision.reason = `Blocked by policy "${policy.name}": operation "${operation}" on tool "${toolName}" is denied.`;
              }
              decision.policy = `${policy.name}@${policy.version}`;
            }
          }
        }
      }
    }

    this.events.emit('policy.enforced', {
      tool: toolName,
      operation,
      allowed: decision.allowed,
      requiresApproval: decision.requiresApproval,
      reason: decision.reason,
    });

    return decision;
  }

  /** Check if a domain is allowed under network policies */
  checkNetworkAccess(domain: string): PolicyDecision {
    for (const policy of this.policies) {
      if (!policy.network_policy) continue;

      if (policy.network_policy.deny_by_default) {
        const allowed = policy.network_policy.allow_domains.some(
          d => domain === d || domain.endsWith('.' + d),
        );
        if (!allowed) {
          return {
            allowed: false,
            requiresApproval: false,
            reason: `Network access to "${domain}" blocked by policy "${policy.name}" (deny-by-default).`,
            policy: `${policy.name}@${policy.version}`,
          };
        }
      }
    }

    return { allowed: true, requiresApproval: false, reason: 'Domain allowed.' };
  }

  /** Check data classification requirements */
  getDataClassification(classificationType: string): { redactionRequired: boolean; retentionDays?: number } {
    for (const policy of this.policies) {
      if (!policy.data_sensitivity?.classifications) continue;
      const cls = policy.data_sensitivity.classifications[classificationType];
      if (cls) {
        return {
          redactionRequired: cls.redaction === 'required',
          retentionDays: cls.retention_days,
        };
      }
    }
    return { redactionRequired: false };
  }
}
