import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import JSZip from 'jszip';
import { APP_REPO_MAP } from './app-repo-map.mjs';

const expectedRepos = new Map([
  ['launcher', 'methastrategy/meApps'],
  ...APP_REPO_MAP.map(({ appDir, repo }) => [appDir.split('/').at(-1), repo]),
]);
const maxArchiveBytes = 256 * 1024 * 1024;
const maxSiteBytes = 320 * 1024 * 1024;
const redirectHosts = new Set(['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export function parseWebArtifactsLock(lock) {
  if (lock?.schemaVersion !== 1 || !Array.isArray(lock.artifacts) || lock.artifacts.length !== expectedRepos.size) {
    throw new Error('Web artifact lock must contain one artifact for each app');
  }
  const seen = new Set();
  for (const entry of lock.artifacts) {
    const legacyLauncher = entry?.id === 'launcher' && entry.repo === 'methastrategy/meCraft-Launcher';
    if (!entry || !expectedRepos.has(entry.id) || seen.has(entry.id) ||
        (!legacyLauncher && entry.repo !== expectedRepos.get(entry.id))) {
      throw new Error('Web artifact lock has an unknown app, source repository, or duplicate app');
    }
    const tagPrefix = entry.id === 'launcher' && !legacyLauncher ? 'launcher-web-v' : 'web-v';
    if (typeof entry.tag !== 'string' || !entry.tag.startsWith(tagPrefix) || !/^[0-9][0-9A-Za-z.-]*$/.test(entry.tag.slice(tagPrefix.length)) || !/^[a-f0-9]{40}$/.test(entry.commit) ||
      entry.asset !== `mecraft-${entry.id}-web.zip` ||
      !Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > maxArchiveBytes ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)) {
      throw new Error(`Invalid web artifact metadata for ${entry.id}`);
    }
    seen.add(entry.id);
  }
  return lock.artifacts;
}

async function downloadWebArtifact(entry) {
  let url = new URL(`https://github.com/${entry.repo}/releases/download/${entry.tag}/${entry.asset}`);
  const signal = AbortSignal.timeout(150_000);
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (url.protocol !== 'https:' || url.username || url.password || !redirectHosts.has(url.hostname)) {
      throw new Error(`Unapproved web artifact host for ${entry.id}`);
    }
    const response = await fetch(url, { redirect: 'manual', signal });
    if (redirectStatuses.has(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error(`Missing web artifact redirect for ${entry.id}`);
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new Error(`Could not download ${entry.id} web artifact (${response.status})`);
    const archive = Buffer.allocUnsafe(entry.size);
    let offset = 0;
    for await (const chunk of response.body) {
      if (offset + chunk.length > archive.length) throw new Error(`Web artifact is larger than the lock for ${entry.id}`);
      archive.set(chunk, offset);
      offset += chunk.length;
    }
    return archive.subarray(0, offset);
  }
  throw new Error(`Too many web artifact redirects for ${entry.id}`);
}

function entryPath(name) {
  const parts = name.replace(/\/$/, '').split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || /[\\:\x00-\x1f]/.test(part))) {
    throw new Error('Unsafe path in web artifact');
  }
  return parts;
}

export async function extractWebArtifact(entry, bytes, target) {
  if (bytes.length !== entry.size || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
    throw new Error(`Web artifact size or SHA-256 mismatch for ${entry.id}`);
  }
  const zip = await JSZip.loadAsync(bytes);
  if (zip.files['index.html']?.dir !== false) throw new Error(`Web artifact has no root index.html for ${entry.id}`);
  let remaining = maxSiteBytes;
  for (const item of Object.values(zip.files)) {
    const originalName = item.unsafeOriginalName ?? item.name;
    const destination = join(target, ...entryPath(originalName));
    if (item.dir) continue;
    const chunks = [];
    await new Promise((resolve, reject) => {
      const stream = item.internalStream('nodebuffer');
      stream.on('data', chunk => {
        remaining -= chunk.length;
        if (remaining < 0) {
          stream.pause();
          reject(new Error(`Unpacked web artifact is too large for ${entry.id}`));
        } else {
          chunks.push(chunk);
        }
      }).on('error', reject).on('end', resolve).resume();
    });
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, Buffer.concat(chunks), { flag: 'wx' });
  }
}

export async function stageWebArtifacts(lockPath, directory) {
  const entries = parseWebArtifactsLock(JSON.parse(await readFile(lockPath, 'utf8')));
  const local = process.env.VERCEL === '1' ? undefined : process.env.MECRAFT_WEB_ARTIFACT_DIR;
  for (const entry of entries) {
    const bytes = local ? await readFile(join(local, entry.asset)) : await downloadWebArtifact(entry);
    await extractWebArtifact(entry, bytes, join(directory, entry.id));
    console.log(`[build-web] Verified ${entry.id} web artifact (${entry.commit.slice(0, 12)})`);
  }
}