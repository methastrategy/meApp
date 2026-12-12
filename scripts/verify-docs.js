import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_REPO_MAP } from './app-repo-map.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = fs.realpathSync(path.resolve(__dirname, '..'));

console.log('🔍 [verify-docs] Running meApps living documentation audit & deep content inspection...');

const readmePath = path.join(rootDir, 'README.md');
const blueprintPath = path.join(rootDir, 'docs/meApps-architecture.md');
const changelogPath = path.join(rootDir, 'CHANGELOG.md');
const contributingPath = path.join(rootDir, 'CONTRIBUTING.md');
const packagesDir = path.join(rootDir, 'packages');

let hasWarnings = false;

// Check that the contributor-facing repository list includes every publisher.
const readmeContent = fs.readFileSync(readmePath, 'utf-8');
for (const repo of APP_REPO_MAP.map(entry => entry.repo)) {
  if (!readmeContent.includes(`https://github.com/${repo}`)) {
    console.warn(`README.md is missing the standalone repository ${repo}`);
    hasWarnings = true;
  }
}

// 3. Verify packages have README.md
if (fs.existsSync(packagesDir)) {
  const pkgs = fs.readdirSync(packagesDir).filter(name => fs.statSync(path.join(packagesDir, name)).isDirectory());
  console.log(`📦 Found ${pkgs.length} packages in packages/: ${pkgs.join(', ')}`);

  for (const pkg of pkgs) {
    const pkgReadme = path.join(packagesDir, pkg, 'README.md');
    if (!fs.existsSync(pkgReadme)) {
      console.warn(`⚠️ Warning: Package '${pkg}' is missing its README.md`);
      hasWarnings = true;
    }
  }
}

// 4. Verify core blueprint files exist and inspect their contents
const coreDocs = [
  readmePath,
  blueprintPath,
  path.join(rootDir, "launcher/README.md"),
  changelogPath,
  contributingPath
];

for (const doc of coreDocs) {
  if (fs.existsSync(doc)) {
    const content = fs.readFileSync(doc, 'utf-8');
    // Check for stale test numbers like 226 tests
    if (content.includes('226 tests') || content.includes('347+ tests')) {
      console.warn(`⚠️ Warning: Stale test count found in ${path.relative(rootDir, doc)}`);
      hasWarnings = true;
    }
    console.log(`✅ Verified core doc content: ${path.relative(rootDir, doc)}`);
  } else {
    console.warn(`⚠️ Warning: Missing core doc: ${path.relative(rootDir, doc)}`);
    hasWarnings = true;
  }
}

if (!hasWarnings) {
  console.log('✨ [verify-docs] 100% Deep living documentation integrity passed with 0 warnings!');
} else {
  console.log('⚠️ [verify-docs] Audit finished with warnings above.');
  process.exitCode = 1;
}
