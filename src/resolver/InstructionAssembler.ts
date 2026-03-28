// ─── Instruction Assembler ──────────────────────────────────────────────────
// Assembles agent instructions from protocol objects in deterministic order.
// Follows ZeroHuman precedence: soul → heartbeat → policy → skills → context.

import type { ResolvedProfile, ResolvedCapability, PolicyDefinition } from '../types/protocol.js';

export interface AssembledInstructions {
  text: string;
  sources: Array<{ type: string; name: string; contribution: string }>;
}

/** Assemble instructions for a profile in deterministic precedence order */
export function assembleInstructions(
  profile: ResolvedProfile,
  taskContext?: string,
): AssembledInstructions {
  const sources: AssembledInstructions['sources'] = [];
  const parts: string[] = [];

  // 1. Runtime system prefix
  const systemPrefix = `You are operating as "${profile.definition.name}" with the role of "${profile.definition.role}".`;
  parts.push(systemPrefix);
  sources.push({ type: 'system', name: 'runtime_prefix', contribution: systemPrefix });

  // 2. Policy-enforced constraints (highest priority after task input)
  const policyBlock = assemblePolicyConstraints(profile);
  if (policyBlock) {
    parts.push('\n## Policy Constraints\n' + policyBlock);
    sources.push({ type: 'policy', name: 'merged_policies', contribution: policyBlock });
  }

  // 3. Soul (identity, values, boundaries)
  if (profile.soul) {
    parts.push('\n## Identity & Values\n' + profile.soul.body);
    sources.push({ type: 'soul', name: 'soul', contribution: profile.soul.body });
  }

  // 4. Profile purpose
  const profilePurpose = `\n## Role\nYou are a ${profile.definition.role}. Your identifier is "${profile.definition.name}".`;
  parts.push(profilePurpose);
  sources.push({ type: 'profile', name: profile.definition.name, contribution: profilePurpose });

  // 5. Heartbeat (run-loop checklist)
  if (profile.heartbeat) {
    parts.push('\n## Operating Procedure (Heartbeat)\n' + profile.heartbeat.body);
    sources.push({ type: 'heartbeat', name: 'heartbeat', contribution: profile.heartbeat.body });
  }

  // 6. Skills (operational procedures)
  for (const cap of profile.capabilities) {
    for (const skill of cap.skills) {
      const skillBlock = `\n### Skill: ${skill.definition.name}\n${skill.definition.description}\n\n${skill.definition.body}`;
      parts.push(skillBlock);
      sources.push({ type: 'skill', name: skill.definition.name, contribution: skillBlock });
    }
  }

  // 7. Budget and operational limits
  if (profile.definition.budgets) {
    const budgetBlock = assembleBudgetInstructions(profile);
    parts.push('\n## Operational Limits\n' + budgetBlock);
    sources.push({ type: 'budget', name: 'limits', contribution: budgetBlock });
  }

  // 8. Tool descriptions (for awareness)
  const toolBlock = assembleToolDescriptions(profile);
  if (toolBlock) {
    parts.push('\n## Available Tools\n' + toolBlock);
    sources.push({ type: 'tools', name: 'tool_descriptions', contribution: toolBlock });
  }

  // 9. Handoff hints
  if (profile.handoffTargets.length > 0) {
    const handoffBlock = `You can hand off work to the following profiles: ${profile.handoffTargets.join(', ')}. Use handoffs when a task falls outside your primary capabilities.`;
    parts.push('\n## Delegation\n' + handoffBlock);
    sources.push({ type: 'handoff', name: 'delegation_hints', contribution: handoffBlock });
  }

  // 10. Artifact requirements
  const artifactBlock = assembleArtifactRequirements(profile);
  if (artifactBlock) {
    parts.push('\n## Expected Artifacts\n' + artifactBlock);
    sources.push({ type: 'artifacts', name: 'artifact_requirements', contribution: artifactBlock });
  }

  // 11. Task-specific context (highest priority)
  if (taskContext) {
    parts.push('\n## Task Context\n' + taskContext);
    sources.push({ type: 'task', name: 'task_context', contribution: taskContext });
  }

  return {
    text: parts.join('\n'),
    sources,
  };
}

function assemblePolicyConstraints(profile: ResolvedProfile): string | null {
  const constraints: string[] = [];

  for (const cap of profile.capabilities) {
    for (const policy of cap.policies) {
      constraints.push(`Policy: ${policy.name} v${policy.version}`);

      if (policy.tool_controls) {
        if (policy.tool_controls.default_needs_approval) {
          constraints.push('- All tool calls require approval by default.');
        }
        if (policy.tool_controls.allow) {
          for (const rule of policy.tool_controls.allow) {
            constraints.push(`- ALLOWED: ${rule.tool} operations: ${rule.operations.join(', ')}`);
          }
        }
        if (policy.tool_controls.deny) {
          for (const rule of policy.tool_controls.deny) {
            const unless = rule.unless ? ` (unless: ${JSON.stringify(rule.unless)})` : '';
            constraints.push(`- DENIED: ${rule.tool} operations: ${rule.operations.join(', ')}${unless}`);
          }
        }
      }

      if (policy.data_sensitivity?.classifications) {
        for (const [cls, rules] of Object.entries(policy.data_sensitivity.classifications)) {
          if (rules.redaction === 'required') {
            constraints.push(`- Data classified as "${cls}" MUST be redacted in outputs.`);
          }
        }
      }

      if (policy.network_policy?.deny_by_default) {
        constraints.push(`- Network access is deny-by-default. Allowed domains: ${policy.network_policy.allow_domains.join(', ')}`);
      }
    }
  }

  return constraints.length > 0 ? constraints.join('\n') : null;
}

function assembleBudgetInstructions(profile: ResolvedProfile): string {
  const lines: string[] = [];
  const b = profile.definition.budgets;
  if (b?.per_run_tokens_max) {
    lines.push(`- Maximum tokens per run: ${b.per_run_tokens_max}`);
  }
  if (b?.monthly_usd_max) {
    lines.push(`- Monthly budget cap: $${b.monthly_usd_max}`);
  }
  if (profile.definition.concurrency?.max_active_tasks) {
    lines.push(`- Maximum concurrent tasks: ${profile.definition.concurrency.max_active_tasks}`);
  }
  return lines.join('\n');
}

function assembleToolDescriptions(profile: ResolvedProfile): string | null {
  const descs: string[] = [];
  for (const cap of profile.capabilities) {
    for (const tool of cap.tools) {
      const t = tool.definition;
      const approval = t.approval?.required ? ' [REQUIRES APPROVAL]' : '';
      descs.push(`- **${t.name}** (v${t.version}): ${t.description}${approval}`);
      if (t.interface?.input_schema) {
        const ops = (t.interface.input_schema as Record<string, unknown>)?.properties as
          Record<string, unknown> | undefined;
        if (ops?.operation) {
          const enumVals = (ops.operation as Record<string, unknown>)?.enum as string[] | undefined;
          if (enumVals) {
            descs.push(`  Operations: ${enumVals.join(', ')}`);
          }
        }
      }
    }
  }
  return descs.length > 0 ? descs.join('\n') : null;
}

function assembleArtifactRequirements(profile: ResolvedProfile): string | null {
  const types: string[] = [];
  for (const cap of profile.capabilities) {
    if (cap.definition.artefacts?.emits) {
      for (const a of cap.definition.artefacts.emits) {
        types.push(a.type);
      }
    }
  }
  if (types.length === 0) return null;
  return `You should produce artifacts of the following types when applicable: ${types.join(', ')}.\nStructure your output clearly so artifacts can be extracted.`;
}
