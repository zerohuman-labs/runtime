// ─── ZeroHuman Protocol Types ───────────────────────────────────────────────
// Canonical TypeScript types for all ZeroHuman protocol objects.
// Derived from zerohuman-v0.1.0 specification.

import { z } from 'zod';

// ─── Manifest (zerohuman.yaml) ──────────────────────────────────────────────

export const ObjectEntrySchema = z.object({
  type: z.enum(['tool', 'skill', 'capability', 'profile', 'policy']),
  id: z.string(),
  path: z.string(),
});

export const ManifestSchema = z.object({
  protocol: z.literal('zerohuman'),
  protocol_version: z.string(),
  name: z.string(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  version: z.string(),
  description: z.string(),
  package_type: z.enum(['pack', 'skill', 'tool']),
  objects: z.array(ObjectEntrySchema),
  compatibility: z.object({
    agents: z.array(z.string()),
  }).optional(),
  source: z.object({
    repo: z.string(),
  }).optional(),
  license: z.string().optional(),
  indexing: z.object({
    discoverable: z.boolean(),
    tags: z.array(z.string()),
  }).optional(),
  trust: z.object({
    publisher: z.string(),
    signatures: z.object({ required: z.boolean() }).optional(),
  }).optional(),
});

export type Manifest = z.infer<typeof ManifestSchema>;
export type ObjectEntry = z.infer<typeof ObjectEntrySchema>;

// ─── Tool (tool.yaml) ──────────────────────────────────────────────────────

export const ToolAuthSchema = z.object({
  scheme: z.enum(['api_key', 'oauth2', 'basic', 'bearer', 'none']),
  token_source: z.string().optional(),
  header: z.string().optional(),
  prefix: z.string().optional(),
  scopes: z.array(z.string()).optional(),
  authorization_url: z.string().optional(),
  token_url: z.string().optional(),
});

export const ToolPermissionsSchema = z.object({
  network: z.object({
    allowed_domains: z.array(z.string()),
  }).optional(),
  data: z.object({
    default_classification: z.string(),
  }).optional(),
});

export const ToolInterfaceSchema = z.object({
  input_schema: z.record(z.unknown()).optional(),
  output_schema: z.record(z.unknown()).optional(),
});

export const ToolDefinitionSchema = z.object({
  kind: z.literal('tool'),
  name: z.string(),
  version: z.string(),
  description: z.string(),
  transport: z.string().optional(),
  base_url: z.string().optional(),
  auth: ToolAuthSchema.optional(),
  permissions: ToolPermissionsSchema.optional(),
  approval: z.object({ required: z.boolean() }).optional(),
  implementation: z.object({
    language: z.string(),
    entrypoint: z.string(),
    function: z.string().optional(),
  }).optional(),
  interface: ToolInterfaceSchema.optional(),
});

export type ToolDefinition = z.infer<typeof ToolDefinitionSchema>;

// ─── Capability (capability.yaml) ───────────────────────────────────────────

export const CapabilityDefinitionSchema = z.object({
  kind: z.literal('capability'),
  name: z.string(),
  version: z.string(),
  description: z.string(),
  tools: z.array(z.object({ ref: z.string() })).optional(),
  skills: z.array(z.object({ ref: z.string() })).optional(),
  policies: z.array(z.object({ ref: z.string() })).optional(),
  evals: z.object({
    suite: z.string(),
    required: z.array(z.string()),
  }).optional(),
  artefacts: z.object({
    emits: z.array(z.object({ type: z.string() })),
  }).optional(),
});

export type CapabilityDefinition = z.infer<typeof CapabilityDefinitionSchema>;

// ─── Profile (profile.yaml) ────────────────────────────────────────────────

export const ProfileDefinitionSchema = z.object({
  kind: z.literal('profile'),
  name: z.string(),
  role: z.string(),
  runtime: z.object({
    engine: z.string(),
    language: z.string().optional(),
  }).optional(),
  model: z.object({
    default: z.string(),
  }).optional(),
  budgets: z.object({
    per_run_tokens_max: z.number().optional(),
    monthly_usd_max: z.number().optional(),
  }).optional(),
  concurrency: z.object({
    max_active_tasks: z.number(),
  }).optional(),
  capabilities: z.array(z.object({ ref: z.string() })).optional(),
  identity: z.object({
    soul: z.string(),
  }).optional(),
  operation: z.object({
    heartbeat: z.string(),
  }).optional(),
  memory: z.object({
    strategy: z.enum(['session', 'persistent']),
    store: z.string(),
  }).optional(),
  handoffs: z.array(z.object({
    profile: z.string(),
    description: z.string().optional(),
  })).optional(),
});

export type ProfileDefinition = z.infer<typeof ProfileDefinitionSchema>;

// ─── Policy (policy.yaml) ──────────────────────────────────────────────────

export const PolicyDefinitionSchema = z.object({
  kind: z.literal('policy'),
  name: z.string(),
  version: z.string(),
  data_sensitivity: z.object({
    classifications: z.record(z.object({
      redaction: z.string(),
      retention_days: z.number(),
    })),
  }).optional(),
  tool_controls: z.object({
    default_needs_approval: z.boolean(),
    allow: z.array(z.object({
      tool: z.string(),
      operations: z.array(z.string()),
    })).optional(),
    deny: z.array(z.object({
      tool: z.string(),
      operations: z.array(z.string()),
      unless: z.record(z.unknown()).optional(),
    })).optional(),
  }).optional(),
  network_policy: z.object({
    deny_by_default: z.boolean(),
    allow_domains: z.array(z.string()),
  }).optional(),
  observability: z.object({
    tracing: z.string(),
    log_tool_io: z.string(),
  }).optional(),
});

export type PolicyDefinition = z.infer<typeof PolicyDefinitionSchema>;

// ─── Skill (SKILL.md frontmatter) ──────────────────────────────────────────

export interface SkillDefinition {
  name: string;
  description: string;
  version?: string;
  body: string;
}

// ─── Soul (SOUL.md) ────────────────────────────────────────────────────────

export interface SoulDefinition {
  body: string;
}

// ─── Heartbeat (HEARTBEAT.md) ───────────────────────────────────────────────

export interface HeartbeatDefinition {
  body: string;
}

// ─── Artifact ──────────────────────────────────────────────────────────────

export interface Artifact {
  artifact_id: string;
  type: string;
  created_at: string;
  trace: { trace_id: string; workflow: string };
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  checks: {
    policy?: string;
    approvals?: Array<{
      tool: string;
      operation?: string;
      approved_by: string;
      at: string;
    }>;
  };
}

// ─── Runtime Event Types ───────────────────────────────────────────────────

export type RuntimeEventType =
  | 'runtime.loaded'
  | 'package.loaded'
  | 'catalog.resolved'
  | 'task.started'
  | 'task.completed'
  | 'task.failed'
  | 'profile.activated'
  | 'handoff.started'
  | 'handoff.completed'
  | 'tool.called'
  | 'tool.completed'
  | 'tool.failed'
  | 'tool.blocked'
  | 'artifact.created'
  | 'approval.requested'
  | 'approval.granted'
  | 'approval.denied'
  | 'policy.enforced'
  | 'instruction.assembled';

export interface RuntimeEvent {
  type: RuntimeEventType;
  timestamp: string;
  data: Record<string, unknown>;
}

// ─── Resolved Objects (post-resolution) ────────────────────────────────────

export interface ResolvedTool {
  definition: ToolDefinition;
  sourcePath: string;
  packageSlug: string;
}

export interface ResolvedSkill {
  definition: SkillDefinition;
  sourcePath: string;
  packageSlug: string;
}

export interface ResolvedCapability {
  definition: CapabilityDefinition;
  tools: ResolvedTool[];
  skills: ResolvedSkill[];
  policies: PolicyDefinition[];
  sourcePath: string;
  packageSlug: string;
}

export interface ResolvedProfile {
  definition: ProfileDefinition;
  capabilities: ResolvedCapability[];
  soul?: SoulDefinition;
  heartbeat?: HeartbeatDefinition;
  handoffTargets: string[];
  sourcePath: string;
  packageSlug: string;
}

// ─── Catalog (merged set of all loaded objects) ────────────────────────────

export interface Catalog {
  manifests: Map<string, Manifest>;
  tools: Map<string, ResolvedTool>;
  skills: Map<string, ResolvedSkill>;
  capabilities: Map<string, ResolvedCapability>;
  profiles: Map<string, ResolvedProfile>;
  policies: Map<string, PolicyDefinition>;
}

// ─── Task & Result ─────────────────────────────────────────────────────────

export interface TaskInput {
  profile: string;
  input: string;
  context?: Record<string, unknown>;
  model?: string;
  maxTokens?: number;
}

export interface TaskResult {
  finalOutput: string;
  artifacts: Artifact[];
  traceId: string;
  events: RuntimeEvent[];
  profileUsed: string;
  toolCalls: Array<{
    tool: string;
    input: Record<string, unknown>;
    output: Record<string, unknown>;
    approved: boolean;
    timestamp: string;
  }>;
  handoffs: Array<{
    from: string;
    to: string;
    reason: string;
    timestamp: string;
  }>;
  duration: number;
}

// ─── Runtime Config ────────────────────────────────────────────────────────

export interface RuntimeConfig {
  root?: string;
  packages?: string[];
  model?: string;
  apiKey?: string;
  approvalMode?: 'auto' | 'interactive' | 'deny';
  tracing?: boolean;
  verbose?: boolean;
  maxTurns?: number;
}
