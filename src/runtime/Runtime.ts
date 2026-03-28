// ─── ZeroHuman Runtime ──────────────────────────────────────────────────────
// Public API for the ZeroHuman runtime: load packages, inspect catalog, run tasks.
//
// Usage:
//   const runtime = await Runtime.load({ root: './my-package' });
//   const result = await runtime.runTask({
//     profile: 'my-specialist',
//     input: 'Do the thing.',
//   });

import { resolve } from 'node:path';
import { loadPackage, resolveSource, type LoadedPackage } from '../loader/index.js';
import { buildCatalog } from '../resolver/CatalogResolver.js';
import { assembleInstructions } from '../resolver/InstructionAssembler.js';
import { EventBus } from '../execution/EventBus.js';
import { TaskRunner } from '../execution/TaskRunner.js';
import type {
  Catalog,
  RuntimeConfig,
  TaskInput,
  TaskResult,
  ResolvedProfile,
  ResolvedCapability,
  ResolvedTool,
  RuntimeEvent,
} from '../types/protocol.js';

export class Runtime {
  private catalog: Catalog;
  private config: RuntimeConfig;
  private events: EventBus;
  private taskRunner: TaskRunner;
  private packages: LoadedPackage[];

  private constructor(
    packages: LoadedPackage[],
    catalog: Catalog,
    config: RuntimeConfig,
    events: EventBus,
  ) {
    this.packages = packages;
    this.catalog = catalog;
    this.config = config;
    this.events = events;
    this.taskRunner = new TaskRunner(config, events);
  }

  // ─── Static Constructors ────────────────────────────────────────────────

  /** Load from a single local package root */
  static async load(config: RuntimeConfig): Promise<Runtime> {
    const events = new EventBus();
    const packages: LoadedPackage[] = [];

    if (config.root) {
      const localPath = resolve(config.root);
      const pkg = await loadPackage(localPath);
      packages.push(pkg);
      events.emit('package.loaded', { slug: pkg.manifest.slug, root: localPath });
    }

    if (config.packages) {
      for (const source of config.packages) {
        const localPath = await resolveSource(source);
        const pkg = await loadPackage(localPath);
        packages.push(pkg);
        events.emit('package.loaded', { slug: pkg.manifest.slug, root: localPath });
      }
    }

    if (packages.length === 0) {
      throw new Error('No packages provided. Use root or packages option.');
    }

    const catalog = buildCatalog(packages);
    events.emit('catalog.resolved', {
      profiles: catalog.profiles.size,
      capabilities: catalog.capabilities.size,
      tools: catalog.tools.size,
      skills: catalog.skills.size,
      policies: catalog.policies.size,
    });

    events.emit('runtime.loaded', {
      packageCount: packages.length,
      model: config.model || 'gpt-4o',
    });

    return new Runtime(packages, catalog, config, events);
  }

  /** Load from a resolved catalog (for advanced use) */
  static fromCatalog(catalog: Catalog, config: RuntimeConfig): Runtime {
    const events = new EventBus();
    events.emit('runtime.loaded', { packageCount: 0, model: config.model || 'gpt-4o' });
    return new Runtime([], catalog, config, events);
  }

  // ─── Introspection ──────────────────────────────────────────────────────

  /** Find a profile by id or definition name */
  private findProfile(nameOrId: string): ResolvedProfile | undefined {
    // Try direct lookup first
    const direct = this.catalog.profiles.get(nameOrId);
    if (direct) return direct;

    // Try by definition name
    for (const [, profile] of this.catalog.profiles) {
      if (profile.definition.name === nameOrId) return profile;
    }
    return undefined;
  }

  /** List all available profiles */
  listProfiles(): Array<{ name: string; role: string; packageSlug: string }> {
    const result: Array<{ name: string; role: string; packageSlug: string }> = [];
    const seen = new Set<string>();
    for (const [key, profile] of this.catalog.profiles) {
      if (seen.has(profile.definition.name)) continue;
      seen.add(profile.definition.name);
      result.push({
        name: profile.definition.name,
        role: profile.definition.role,
        packageSlug: profile.packageSlug,
      });
    }
    return result;
  }

  /** List all available capabilities */
  listCapabilities(): Array<{ name: string; version: string; description: string; packageSlug: string }> {
    const result: Array<{ name: string; version: string; description: string; packageSlug: string }> = [];
    const seen = new Set<string>();
    for (const [key, cap] of this.catalog.capabilities) {
      if (seen.has(cap.definition.name)) continue;
      seen.add(cap.definition.name);
      result.push({
        name: cap.definition.name,
        version: cap.definition.version,
        description: cap.definition.description,
        packageSlug: cap.packageSlug,
      });
    }
    return result;
  }

  /** List all available tools */
  listTools(): Array<{ name: string; version: string; description: string; transport?: string; packageSlug: string }> {
    const result: Array<{ name: string; version: string; description: string; transport?: string; packageSlug: string }> = [];
    const seen = new Set<string>();
    for (const [key, tool] of this.catalog.tools) {
      if (seen.has(tool.definition.name)) continue;
      seen.add(tool.definition.name);
      result.push({
        name: tool.definition.name,
        version: tool.definition.version,
        description: tool.definition.description,
        transport: tool.definition.transport,
        packageSlug: tool.packageSlug,
      });
    }
    return result;
  }

  /** List all available skills */
  listSkills(): Array<{ name: string; description: string; packageSlug: string }> {
    const result: Array<{ name: string; description: string; packageSlug: string }> = [];
    const seen = new Set<string>();
    for (const [key, skill] of this.catalog.skills) {
      if (seen.has(skill.definition.name)) continue;
      seen.add(skill.definition.name);
      result.push({
        name: skill.definition.name,
        description: skill.definition.description,
        packageSlug: skill.packageSlug,
      });
    }
    return result;
  }

  /** Describe a profile in detail */
  describeProfile(profileName: string): {
    profile: ResolvedProfile;
    capabilities: ResolvedCapability[];
    tools: ResolvedTool[];
    assembledInstructions: string;
    instructionSources: Array<{ type: string; name: string }>;
  } | null {
    const profile = this.findProfile(profileName);
    if (!profile) return null;

    const assembled = assembleInstructions(profile);
    const tools: ResolvedTool[] = [];
    for (const cap of profile.capabilities) {
      tools.push(...cap.tools);
    }

    return {
      profile,
      capabilities: profile.capabilities,
      tools,
      assembledInstructions: assembled.text,
      instructionSources: assembled.sources.map(s => ({ type: s.type, name: s.name })),
    };
  }

  /** Explain how a profile's instructions are resolved */
  explainResolution(profileName: string): string | null {
    const profile = this.findProfile(profileName);
    if (!profile) return null;

    const assembled = assembleInstructions(profile);
    const lines: string[] = [
      `Resolution for profile: ${profile.definition.name}`,
      `Role: ${profile.definition.role}`,
      `Package: ${profile.packageSlug}`,
      '',
      'Instruction sources (in precedence order):',
    ];

    for (const src of assembled.sources) {
      lines.push(`  [${src.type}] ${src.name} (${src.contribution.length} chars)`);
    }

    lines.push('', `Total instruction length: ${assembled.text.length} chars`);

    return lines.join('\n');
  }

  // ─── Execution ──────────────────────────────────────────────────────────

  /** Run a task against a specific profile */
  async runTask(task: TaskInput): Promise<TaskResult> {
    return this.taskRunner.run(task, this.catalog);
  }

  // ─── Validation ─────────────────────────────────────────────────────────

  /** Validate the current catalog */
  validate(): { valid: boolean; errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check all profiles have resolvable capabilities
    for (const [name, profile] of this.catalog.profiles) {
      if (profile.definition.capabilities) {
        for (const capRef of profile.definition.capabilities) {
          const found = profile.capabilities.length > 0;
          if (!found) {
            errors.push(`Profile "${name}": capability reference "${capRef.ref}" could not be resolved.`);
          }
        }
      }
      if (!profile.soul) {
        warnings.push(`Profile "${name}": no SOUL.md found.`);
      }
      if (!profile.heartbeat) {
        warnings.push(`Profile "${name}": no HEARTBEAT.md found.`);
      }
    }

    // Check all capabilities have resolvable tools and skills
    for (const [name, cap] of this.catalog.capabilities) {
      if (cap.tools.length === 0 && cap.definition.tools && cap.definition.tools.length > 0) {
        errors.push(`Capability "${name}": tool references could not be resolved.`);
      }
      if (cap.skills.length === 0 && cap.definition.skills && cap.definition.skills.length > 0) {
        errors.push(`Capability "${name}": skill references could not be resolved.`);
      }
    }

    // Check for orphaned handoff targets
    for (const [name, profile] of this.catalog.profiles) {
      for (const target of profile.handoffTargets) {
        if (!this.catalog.profiles.has(target)) {
          warnings.push(`Profile "${name}": handoff target "${target}" not found in catalog.`);
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  // ─── Event Access ───────────────────────────────────────────────────────

  /** Subscribe to runtime events */
  on(type: import('../types/protocol.js').RuntimeEventType, handler: (event: RuntimeEvent) => void): void {
    this.events.on(type, handler);
  }

  /** Subscribe to all runtime events */
  onAny(handler: (event: RuntimeEvent) => void): void {
    this.events.onAny(handler);
  }

  /** Get the event log */
  getEventLog(): RuntimeEvent[] {
    return this.events.getLog();
  }

  /** Get the underlying catalog */
  getCatalog(): Catalog {
    return this.catalog;
  }
}
