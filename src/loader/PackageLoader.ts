// ─── Package Loader ─────────────────────────────────────────────────────────
// Loads ZeroHuman protocol packages from local filesystem or remote sources.
// Parses zerohuman.yaml manifests, tool.yaml, capability.yaml, profile.yaml,
// policy.yaml, SKILL.md, SOUL.md, and HEARTBEAT.md files.

import { readFile, readdir, stat, access } from 'node:fs/promises';
import { join, resolve, dirname, basename } from 'node:path';
import yaml from 'js-yaml';
import {
  ManifestSchema,
  ToolDefinitionSchema,
  CapabilityDefinitionSchema,
  ProfileDefinitionSchema,
  PolicyDefinitionSchema,
  type Manifest,
  type ToolDefinition,
  type CapabilityDefinition,
  type ProfileDefinition,
  type PolicyDefinition,
  type SkillDefinition,
  type SoulDefinition,
  type HeartbeatDefinition,
} from '../types/protocol.js';

export interface LoadedPackage {
  manifest: Manifest;
  root: string;
  tools: Map<string, ToolDefinition>;
  capabilities: Map<string, CapabilityDefinition>;
  profiles: Map<string, ProfileDefinition>;
  policies: Map<string, PolicyDefinition>;
  skills: Map<string, SkillDefinition>;
  souls: Map<string, SoulDefinition>;
  heartbeats: Map<string, HeartbeatDefinition>;
}

/** Check if a path exists */
async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Read and parse a YAML file */
async function loadYaml<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath, 'utf-8');
  return yaml.load(raw) as T;
}

/** Parse SKILL.md with YAML frontmatter */
function parseSkillMd(content: string, filePath: string): SkillDefinition {
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (fmMatch) {
    const frontmatter = yaml.load(fmMatch[1]) as Record<string, unknown>;
    return {
      name: (frontmatter.name as string) || basename(dirname(filePath)),
      description: (frontmatter.description as string) || '',
      version: (frontmatter.metadata as Record<string, unknown>)?.semver as string | undefined,
      body: fmMatch[2].trim(),
    };
  }
  // No frontmatter — use directory name and full body
  return {
    name: basename(dirname(filePath)),
    description: '',
    body: content.trim(),
  };
}

/** Load a single ZeroHuman package from a root directory */
export async function loadPackage(root: string): Promise<LoadedPackage> {
  const absRoot = resolve(root);
  const manifestPath = join(absRoot, 'zerohuman.yaml');

  if (!await exists(manifestPath)) {
    throw new Error(`No zerohuman.yaml found at ${absRoot}`);
  }

  const rawManifest = await loadYaml<unknown>(manifestPath);
  const parsed = ManifestSchema.safeParse(rawManifest);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid zerohuman.yaml:\n${issues.join('\n')}`);
  }
  const manifest = parsed.data;

  const pkg: LoadedPackage = {
    manifest,
    root: absRoot,
    tools: new Map(),
    capabilities: new Map(),
    profiles: new Map(),
    policies: new Map(),
    skills: new Map(),
    souls: new Map(),
    heartbeats: new Map(),
  };

  // Load all declared objects
  for (const obj of manifest.objects) {
    const objPath = join(absRoot, obj.path);
    switch (obj.type) {
      case 'tool':
        await loadTool(pkg, obj.id, objPath);
        break;
      case 'skill':
        await loadSkill(pkg, obj.id, objPath);
        break;
      case 'capability':
        await loadCapability(pkg, obj.id, objPath);
        break;
      case 'profile':
        await loadProfile(pkg, obj.id, objPath);
        break;
      case 'policy':
        await loadPolicy(pkg, obj.id, objPath);
        break;
    }
  }

  // Auto-discover objects not explicitly listed (scan directories)
  await autodiscoverObjects(pkg, absRoot);

  return pkg;
}

async function loadTool(pkg: LoadedPackage, id: string, dirPath: string): Promise<void> {
  const toolFile = join(dirPath, 'tool.yaml');
  if (!await exists(toolFile)) return;
  const raw = await loadYaml<unknown>(toolFile);
  const parsed = ToolDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid tool.yaml at ${toolFile}: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ')}`);
  }
  pkg.tools.set(id, parsed.data);
}

async function loadSkill(pkg: LoadedPackage, id: string, dirPath: string): Promise<void> {
  const skillFile = join(dirPath, 'SKILL.md');
  if (!await exists(skillFile)) return;
  const content = await readFile(skillFile, 'utf-8');
  pkg.skills.set(id, parseSkillMd(content, skillFile));
}

async function loadCapability(pkg: LoadedPackage, id: string, dirPath: string): Promise<void> {
  const capFile = join(dirPath, 'capability.yaml');
  if (!await exists(capFile)) return;
  const raw = await loadYaml<unknown>(capFile);
  const parsed = CapabilityDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid capability.yaml at ${capFile}: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ')}`);
  }
  pkg.capabilities.set(id, parsed.data);
}

async function loadProfile(pkg: LoadedPackage, id: string, dirPath: string): Promise<void> {
  const profileFile = join(dirPath, 'profile.yaml');
  if (!await exists(profileFile)) return;
  const raw = await loadYaml<unknown>(profileFile);
  const parsed = ProfileDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid profile.yaml at ${profileFile}: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ')}`);
  }
  pkg.profiles.set(id, parsed.data);

  // Load soul and heartbeat if referenced
  if (parsed.data.identity?.soul) {
    const soulPath = join(pkg.root, parsed.data.identity.soul);
    if (await exists(soulPath)) {
      const content = await readFile(soulPath, 'utf-8');
      pkg.souls.set(id, { body: content.trim() });
    }
  }
  if (parsed.data.operation?.heartbeat) {
    const hbPath = join(pkg.root, parsed.data.operation.heartbeat);
    if (await exists(hbPath)) {
      const content = await readFile(hbPath, 'utf-8');
      pkg.heartbeats.set(id, { body: content.trim() });
    }
  }
}

async function loadPolicy(pkg: LoadedPackage, id: string, dirPath: string): Promise<void> {
  const policyFile = join(dirPath, 'policy.yaml');
  if (!await exists(policyFile)) return;
  const raw = await loadYaml<unknown>(policyFile);
  const parsed = PolicyDefinitionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid policy.yaml at ${policyFile}: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ')}`);
  }
  pkg.policies.set(id, parsed.data);
}

/** Auto-discover protocol objects by scanning standard directories */
async function autodiscoverObjects(pkg: LoadedPackage, root: string): Promise<void> {
  const dirs: Array<{ dir: string; type: string }> = [
    { dir: 'tools', type: 'tool' },
    { dir: 'skills', type: 'skill' },
    { dir: 'capabilities', type: 'capability' },
    { dir: 'profiles', type: 'profile' },
    { dir: 'policies', type: 'policy' },
  ];

  for (const { dir, type } of dirs) {
    const dirPath = join(root, dir);
    if (!await exists(dirPath)) continue;
    const s = await stat(dirPath);
    if (!s.isDirectory()) continue;

    const entries = await readdir(dirPath);
    for (const entry of entries) {
      const entryPath = join(dirPath, entry);
      const entryStat = await stat(entryPath);
      if (!entryStat.isDirectory()) continue;

      const id = entry;
      switch (type) {
        case 'tool':
          if (!pkg.tools.has(id)) await loadTool(pkg, id, entryPath);
          break;
        case 'skill':
          if (!pkg.skills.has(id)) await loadSkill(pkg, id, entryPath);
          break;
        case 'capability':
          if (!pkg.capabilities.has(id)) await loadCapability(pkg, id, entryPath);
          break;
        case 'profile':
          if (!pkg.profiles.has(id)) await loadProfile(pkg, id, entryPath);
          break;
        case 'policy':
          if (!pkg.policies.has(id)) await loadPolicy(pkg, id, entryPath);
          break;
      }
    }
  }
}
