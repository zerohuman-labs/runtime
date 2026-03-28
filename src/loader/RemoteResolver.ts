// ─── Remote Resolver ────────────────────────────────────────────────────────
// Downloads ZeroHuman packages from remote Git repositories when needed.

import { exec } from 'node:child_process';
import { access, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { tmpdir, homedir } from 'node:os';

const execAsync = promisify(exec);

const CACHE_DIR = join(homedir(), '.zerohuman', 'cache', 'packages');

/** Check if a path exists */
async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export interface ResolvedSource {
  type: 'local' | 'git';
  localPath: string;
  isTemp: boolean;
  owner?: string;
  repo?: string;
  ref?: string;
}

/** Parse a package source string into a resolved source */
export function parseSource(source: string): ResolvedSource {
  // Local path
  if (source.startsWith('.') || source.startsWith('/') || source.startsWith('~') || /^[A-Z]:\\/.test(source)) {
    return { type: 'local', localPath: source, isTemp: false };
  }

  // GitHub shorthand: owner/repo or owner/repo#ref
  const ghShort = source.match(/^([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+?)(?:#(.+))?$/);
  if (ghShort) {
    return {
      type: 'git',
      localPath: '',
      isTemp: false,
      owner: ghShort[1],
      repo: ghShort[2],
      ref: ghShort[3],
    };
  }

  // Full git URL
  const gitUrl = source.match(/(?:https?:\/\/|git@)(?:github\.com|gitlab\.com)[/:]([^/]+)\/([^/.]+?)(?:\.git)?(?:#(.+))?$/);
  if (gitUrl) {
    return {
      type: 'git',
      localPath: '',
      isTemp: false,
      owner: gitUrl[1],
      repo: gitUrl[2],
      ref: gitUrl[3],
    };
  }

  // Fall back to local
  return { type: 'local', localPath: source, isTemp: false };
}

/** Clone or pull a git repository to the local cache */
export async function resolveRemotePackage(source: ResolvedSource): Promise<string> {
  if (source.type === 'local') return source.localPath;

  const owner = source.owner!;
  const repo = source.repo!;
  const ref = source.ref || 'main';
  const cacheKey = `${owner}--${repo}--${ref}`;
  const cachePath = join(CACHE_DIR, cacheKey);

  if (await exists(cachePath)) {
    // Pull latest
    try {
      await execAsync('git pull --ff-only', { cwd: cachePath, timeout: 30000 });
    } catch {
      // If pull fails, re-clone
      await rm(cachePath, { recursive: true, force: true });
      await cloneRepo(owner, repo, ref, cachePath);
    }
  } else {
    await cloneRepo(owner, repo, ref, cachePath);
  }

  return cachePath;
}

async function cloneRepo(owner: string, repo: string, ref: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true });
  const url = `https://github.com/${owner}/${repo}.git`;
  await execAsync(`git clone --depth 1 --branch ${ref} ${url} ${dest}`, { timeout: 60000 });
}

/** Resolve a source string to a local path, downloading if needed */
export async function resolveSource(source: string): Promise<string> {
  const parsed = parseSource(source);
  if (parsed.type === 'local') return parsed.localPath;
  return resolveRemotePackage(parsed);
}
