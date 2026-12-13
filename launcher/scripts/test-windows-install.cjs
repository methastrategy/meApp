const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { access, mkdir, readFile, writeFile } = require('node:fs/promises');
const { dirname, join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const baselines = new Map([
  ['1.0.13', 'ba19fda74f8c978abd6a04b868aac4a0b1cc79622a109d191fbc668e1fe52a32'],
  ['1.14.2', 'f1e7def91c437194877df9882153d880ee82fac741fced4731833954b7c13161'],
]);

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

function silentSetup(file) {
  execFileSync(file, ['/S'], { windowsHide: true, timeout: 180_000 });
}

function assertInstalledVersion(file, version) {
  const productVersion = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    '(Get-Item -LiteralPath $env:MECRAFT_QA_LAUNCHER -ErrorAction Stop).VersionInfo.ProductVersion',
  ], {
    env: { ...process.env, MECRAFT_QA_LAUNCHER: file },
    encoding: 'utf8', windowsHide: true, timeout: 15_000,
  });
  assert.equal(productVersion.trim().split('.').slice(0, 3).join('.'), version);
}

async function verifyLaunch(file) {
  const child = spawn(file, [], { windowsHide: true, stdio: 'ignore' });
  const exited = new Promise(resolve => child.once('exit', resolve));
  try {
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    await delay(6_000);
    assert.equal(child.exitCode, null, 'Launcher closed during startup');
  } finally {
    if (child.exitCode === null && child.pid) {
      child.kill();
      await Promise.race([exited, delay(4_000)]);
    }
  }
}

async function uninstall(installed, uninstaller) {
  silentSetup(uninstaller);
  for (let attempt = 0; attempt < 15; attempt++) {
    if (!await exists(installed)) return;
    await delay(2_000);
  }
  throw new Error('The Launcher executable survived uninstall');
}

async function downloadBaseline(version, expectedHash, directory) {
  const name = `meCraft_${version}_x64-setup.exe`;
  const installer = join(directory, name);
  const response = await fetch(
    `https://github.com/methastrategy/meCraft/releases/download/${version}/${name}`,
    { signal: AbortSignal.timeout(120_000) },
  );
  assert.ok(response.ok, `Baseline ${version} download failed`);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedHash);
  await writeFile(installer, bytes);
  return installer;
}

async function main() {
  assert.equal(process.platform, 'win32');
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Installation requires a disposable Windows runner');
  const installer = resolve(process.argv[2]);
  const { version } = require('../package.json');
  assert.ok(!baselines.has(version), 'Run the upgrade check with a candidate on a new version');
  const appData = process.env.LOCALAPPDATA;
  const directory = join(appData, 'meApps');
  const legacyInstalled = join(appData, 'meCraft', 'mecraft-launcher.exe');
  const installed = join(directory, 'mecraft-launcher.exe');
  const uninstaller = join(directory, 'uninstall.exe');
  const profile = join(appData, 'com.mecraft.launcher');
  const marker = join(profile, 'upgrade-survival-check.txt');

  assert.ok(!await exists(installed), 'Expected a clean Windows runner');
  silentSetup(installer);
  assertInstalledVersion(installed, version);
  await verifyLaunch(installed);
  await uninstall(installed, uninstaller);
  console.log(`Clean install, launch and uninstall passed for ${version}`);

  for (const [previous, hash] of baselines) {
    const baseline = await downloadBaseline(previous, hash, process.env.RUNNER_TEMP);
    silentSetup(baseline);
    assertInstalledVersion(legacyInstalled, previous);
    await mkdir(profile, { recursive: true });
    await writeFile(marker, previous);
    silentSetup(installer);
    assertInstalledVersion(installed, version);
    assert.equal(await readFile(marker, 'utf8'), previous, 'Upgrade did not retain the existing profile');
    await verifyLaunch(installed);
    await uninstall(installed, uninstaller);
    console.log(`Upgrade from ${previous} to ${version} retained the profile`);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
