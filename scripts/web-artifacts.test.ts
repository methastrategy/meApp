import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { expect, test } from 'vitest';
import { APP_REPO_MAP } from './app-repo-map.mjs';
import { extractWebArtifact, parseWebArtifactsLock } from './web-artifacts.js';

const sources = [
  { id: 'launcher', repo: 'methastrategy/meCraft-Launcher' },
  ...APP_REPO_MAP.map(({ appDir, repo }) => ({ id: appDir.split('/').at(-1)!, repo })),
];
const artifacts = sources.map(({ id, repo }) => ({
  id,
  repo,
  tag: 'web-v1',
  commit: 'a'.repeat(40),
  asset: `mecraft-${id}-web.zip`,
  size: 1,
  sha256: 'b'.repeat(64),
}));

test('requires a pinned artifact from the expected repository for every app', () => {
  const parse = (entries: typeof artifacts) => parseWebArtifactsLock({ schemaVersion: 1, artifacts: entries });
  expect(parse(artifacts)).toHaveLength(15);
  const launcher = { ...artifacts[0], repo: 'methastrategy/meApps', tag: 'launcher-web-v1' };
  expect(parse([launcher, ...artifacts.slice(1)])[0]).toEqual(launcher);
  expect(() => parse([{ ...launcher, tag: 'web-v1' }, ...artifacts.slice(1)])).toThrow();
  expect(() => parse(artifacts.slice(1))).toThrow();
  expect(() => parse([artifacts[1], ...artifacts.slice(1)])).toThrow();
  expect(() => parse([{ ...artifacts[0], repo: 'elsewhere/meCraft-Launcher' }, ...artifacts.slice(1)])).toThrow();
  expect(() => parse([{ ...artifacts[0], tag: 'latest' }, ...artifacts.slice(1)])).toThrow();
});

async function fixture(files: Record<string, string>) {
  const zip = new JSZip();
  for (const [file, data] of Object.entries(files)) zip.file(file, data);
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });
  return {
    bytes,
    entry: { ...artifacts[0], size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') },
  };
}

test('checks contents and installs assets beneath the app root', async () => {
  const target = await mkdtemp(join(tmpdir(), 'mecraft-artifact-test-'));
  try {
    const { entry, bytes } = await fixture({ 'index.html': '<main>meCraft</main>', 'assets/app.js': 'hello' });
    await expect(extractWebArtifact({ ...entry, sha256: '0'.repeat(64) }, bytes, target)).rejects.toThrow('SHA-256');
    await extractWebArtifact(entry, bytes, target);
    expect(await readFile(join(target, 'assets/app.js'), 'utf8')).toBe('hello');
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test('rejects a missing entry point and paths that escape the app root', async () => {
  const target = await mkdtemp(join(tmpdir(), 'mecraft-artifact-test-'));
  try {
    const missing = await fixture({ 'assets/app.js': 'hello' });
    await expect(extractWebArtifact(missing.entry, missing.bytes, target)).rejects.toThrow('root index.html');
    const escaped = await fixture({ 'index.html': 'hello', '../outside.txt': 'unused' });
    await expect(extractWebArtifact(escaped.entry, escaped.bytes, target)).rejects.toThrow('Unsafe path');
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});