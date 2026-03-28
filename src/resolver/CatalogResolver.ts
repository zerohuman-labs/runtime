// ─── Catalog Resolver ───────────────────────────────────────────────────────
// Resolves loaded packages into a unified catalog with cross-references.
// Handles capability→tool/skill/policy resolution and profile→capability binding.

import { join, dirname } from 'node:path';
import type { LoadedPackage } from '../loader/PackageLoader.js';
import type {
  Catalog,
  ResolvedTool,
  ResolvedSkill,
  ResolvedCapability,
  ResolvedProfile,
  PolicyDefinition,
  CapabilityDefinition,
} from '../types/protocol.js';

/** Build a unified catalog from one or more loaded packages */
export function buildCatalog(packages: LoadedPackage[]): Catalog {
  const catalog: Catalog = {
    manifests: new Map(),
    tools: new Map(),
    skills: new Map(),
    capabilities: new Map(),
    profiles: new Map(),
    policies: new Map(),
  };

  for (const pkg of packages) {
    const slug = pkg.manifest.slug;
    catalog.manifests.set(slug, pkg.manifest);

    // Register tools
    for (const [id, def] of pkg.tools) {
      const key = `${slug}/${id}`;
      catalog.tools.set(key, {
        definition: def,
        sourcePath: join(pkg.root, 'tools', id),
        packageSlug: slug,
      });
      // Also register short name for intra-package refs
      if (!catalog.tools.has(id)) {
        catalog.tools.set(id, {
          definition: def,
          sourcePath: join(pkg.root, 'tools', id),
          packageSlug: slug,
        });
      }
    }

    // Register skills
    for (const [id, def] of pkg.skills) {
      const key = `${slug}/${id}`;
      catalog.skills.set(key, {
        definition: def,
        sourcePath: join(pkg.root, 'skills', id),
        packageSlug: slug,
      });
      if (!catalog.skills.has(id)) {
        catalog.skills.set(id, {
          definition: def,
          sourcePath: join(pkg.root, 'skills', id),
          packageSlug: slug,
        });
      }
    }

    // Register policies
    for (const [id, def] of pkg.policies) {
      const key = `${slug}/${id}`;
      catalog.policies.set(key, def);
      if (!catalog.policies.has(id)) {
        catalog.policies.set(id, def);
      }
    }

    // Resolve capabilities (bind tools, skills, policies)
    for (const [id, capDef] of pkg.capabilities) {
      const resolved = resolveCapability(capDef, id, slug, pkg, catalog);
      const key = `${slug}/${id}`;
      catalog.capabilities.set(key, resolved);
      if (!catalog.capabilities.has(id)) {
        catalog.capabilities.set(id, resolved);
      }
    }

    // Resolve profiles (bind capabilities, soul, heartbeat)
    for (const [id, profDef] of pkg.profiles) {
      const resolved = resolveProfile(profDef, id, slug, pkg, catalog);
      const key = `${slug}/${id}`;
      catalog.profiles.set(key, resolved);
      if (!catalog.profiles.has(id)) {
        catalog.profiles.set(id, resolved);
      }
    }
  }

  return catalog;
}

/** Resolve a capability definition to its tools, skills, and policies */
function resolveCapability(
  capDef: CapabilityDefinition,
  id: string,
  slug: string,
  pkg: LoadedPackage,
  catalog: Catalog,
): ResolvedCapability {
  const tools: ResolvedTool[] = [];
  const skills: ResolvedSkill[] = [];
  const policies: PolicyDefinition[] = [];

  // Resolve tool references
  if (capDef.tools) {
    for (const ref of capDef.tools) {
      const toolId = extractIdFromRef(ref.ref, 'tools', 'tool.yaml');
      const tool = catalog.tools.get(toolId) || catalog.tools.get(`${slug}/${toolId}`);
      if (tool) tools.push(tool);
    }
  }

  // Resolve skill references
  if (capDef.skills) {
    for (const ref of capDef.skills) {
      const skillId = extractIdFromRef(ref.ref, 'skills', 'SKILL.md');
      const skill = catalog.skills.get(skillId) || catalog.skills.get(`${slug}/${skillId}`);
      if (skill) skills.push(skill);
    }
  }

  // Resolve policy references
  if (capDef.policies) {
    for (const ref of capDef.policies) {
      const policyId = extractIdFromRef(ref.ref, 'policies', 'policy.yaml');
      const policy = catalog.policies.get(policyId) || catalog.policies.get(`${slug}/${policyId}`);
      if (policy) policies.push(policy);
    }
  }

  return {
    definition: capDef,
    tools,
    skills,
    policies,
    sourcePath: join(pkg.root, 'capabilities', id),
    packageSlug: slug,
  };
}

/** Resolve a profile definition to its capabilities, soul, and heartbeat */
function resolveProfile(
  profDef: import('../types/protocol.js').ProfileDefinition,
  id: string,
  slug: string,
  pkg: LoadedPackage,
  catalog: Catalog,
): ResolvedProfile {
  const capabilities: ResolvedCapability[] = [];

  if (profDef.capabilities) {
    for (const ref of profDef.capabilities) {
      const capId = extractIdFromRef(ref.ref, 'capabilities', 'capability.yaml');
      const cap = catalog.capabilities.get(capId) || catalog.capabilities.get(`${slug}/${capId}`);
      if (cap) capabilities.push(cap);
    }
  }

  const soul = pkg.souls.get(id);
  const heartbeat = pkg.heartbeats.get(id);

  const handoffTargets: string[] = [];
  if (profDef.handoffs) {
    for (const h of profDef.handoffs) {
      handoffTargets.push(h.profile);
    }
  }

  return {
    definition: profDef,
    capabilities,
    soul,
    heartbeat,
    handoffTargets,
    sourcePath: join(pkg.root, 'profiles', id),
    packageSlug: slug,
  };
}

/** Extract an object ID from a file reference path
 *  e.g. "tools/acmecrm/tool.yaml" -> "acmecrm"
 *  e.g. "skills/segmentation/SKILL.md" -> "segmentation"
 *  e.g. "policies/pii/policy.yaml" -> "pii"
 */
function extractIdFromRef(ref: string, prefix: string, filename: string): string {
  // Normalize separators
  const normalized = ref.replace(/\\/g, '/');

  // Try to extract: prefix/id/filename or prefix/id
  const parts = normalized.split('/');
  const prefixIdx = parts.indexOf(prefix.replace(/\/$/, ''));
  if (prefixIdx >= 0 && parts.length > prefixIdx + 1) {
    return parts[prefixIdx + 1];
  }

  // Fallback to dirname-based extraction
  const d = dirname(normalized);
  const lastPart = d.split('/').pop();
  return lastPart || normalized;
}
