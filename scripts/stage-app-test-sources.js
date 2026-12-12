import { execFile } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parseWebArtifactsLock } from './web-artifacts.js';

const execute = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, '.cache', 'standalone-test-apps');
const entries = parseWebArtifactsLock(JSON.parse(await readFile(join(root, 'catalog', 'web-artifacts.lock.json'), 'utf8')));

async function stage(entry) {
  const app = entry.id === 'launcher' ? 'mecraft-launcher' : entry.id;
  const checkout = join(directory, app);
  await mkdir(checkout, { recursive: true });
  const run = (...args) => execute('git', ['-C', checkout, ...args]);
  await run('init', '--quiet');
  const head = await run('rev-parse', '--verify', 'HEAD').catch(() => undefined);
  if (head?.stdout.trim() !== entry.commit) {
    await run('fetch', '--quiet', '--depth=1', `https://github.com/${entry.repo}.git`, entry.commit);
    const fetched = await run('rev-parse', 'FETCH_HEAD');
    if (fetched.stdout.trim() !== entry.commit) throw new Error(`Unexpected source revision for ${app}`);
    await run('checkout', '--quiet', '--detach', entry.commit);
  }
  const status = await run('status', '--porcelain', '--untracked-files=all');
  if (status.stdout) throw new Error(`Local edits in the test checkout for ${app}. Use a clean test checkout.`);
}

for (let offset = 0; offset < entries.length; offset += 4) {
  await Promise.all(entries.slice(offset, offset + 4).map(stage));
}

const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run the portal test suite with npm test.');
// The staged IDE imports CodeMirror and xterm from its own standalone lockfile.
await execute(process.execPath, [npmCli, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
  cwd: join(directory, 'meide'),
});