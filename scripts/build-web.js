import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { stageWebArtifacts } from './web-artifacts.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = fs.realpathSync(path.resolve(__dirname, '..'));

console.log('[build-web] Starting unified meApps multi-app web build...');

// 0. Validate and build central catalog (v2.json + v1.json)
console.log('[build-web] Validating and building catalog/v2.json and catalog/v1.json...');
execSync('node scripts/build-catalog.js', { cwd: rootDir, stdio: 'inherit' });

const lockPath = path.join(rootDir, 'catalog', 'web-artifacts.lock.json');
const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mecraft-web-'));
const sourceDist = id => path.join(artifactDir, id);

try {
  for (const file of ['stable.json', 'stable.json.sig']) {
    fs.accessSync(path.join(rootDir, 'public', 'updates', 'launcher', file));
  }
  await stageWebArtifacts(lockPath, artifactDir);
// 2. Prepare root dist directory
const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  try {
    const entries = fs.readdirSync(distDir);
    for (const entry of entries) {
      try {
        fs.rmSync(path.join(distDir, entry), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      } catch {
        // Ignore files locked by active processes; will be overwritten
      }
    }
  } catch {
    // Directory access fallback
  }
} else {
  fs.mkdirSync(distDir, { recursive: true });
}

// Helper to copy directory recursively with Windows EBUSY retry
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          fs.copyFileSync(srcPath, destPath);
          break;
        } catch (err) {
          if (attempt === 4) throw err;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
        }
      }
    }
  }
}

// 3. Assemble distribution:
// Root (/) -> meApps Launcher Web Portal (build launcher/ directly when present, fallback to staged artifact)
const launcherDir = path.join(rootDir, 'launcher');
const launcherDistDir = path.join(launcherDir, 'dist');
let rootPortalSource = sourceDist('launcher');
if (fs.existsSync(path.join(launcherDir, 'package.json'))) {
  console.log('[build-web] Building launcher/ directly for root web portal...');
  execSync('npm run build', { cwd: launcherDir, stdio: 'inherit' });
  if (fs.existsSync(path.join(launcherDistDir, 'index.html'))) {
    rootPortalSource = launcherDistDir;
  } else {
    console.warn('[build-web] launcher/dist/index.html missing after build; falling back to staged launcher artifact.');
  }
} else {
  console.log('[build-web] launcher/ directory absent; using staged launcher web artifact.');
}
console.log(`[build-web] Assembling root portal from ${rootPortalSource === launcherDistDir ? 'local launcher/dist' : 'staged launcher web artifact'}...`);
copyDir(rootPortalSource, distDir);

// Subpath (/mepdf) -> mePDF Studio
console.log('[build-web] Assembling mePDF Studio into dist/mepdf...');
copyDir(sourceDist('mepdf'), path.join(distDir, 'mepdf'));

// Subpath (/mephoto) -> mePhoto Studio
console.log('[build-web] Assembling mePhoto Studio into dist/mephoto...');
copyDir(sourceDist('mephoto'), path.join(distDir, 'mephoto'));

// Subpath (/medrop) -> meDrop Radial Converter
console.log('[build-web] Assembling meDrop Radial Converter into dist/medrop...');
copyDir(sourceDist('medrop'), path.join(distDir, 'medrop'));

// Subpath (/medocs) -> meDocs Studio (+ /medoc backward-compatible redirect)
console.log('[build-web] Assembling meDocs Studio into dist/medocs...');
copyDir(sourceDist('medocs'), path.join(distDir, 'medocs'));
const legacyMedocDir = path.join(distDir, 'medoc');
fs.mkdirSync(legacyMedocDir, { recursive: true });
fs.writeFileSync(
  path.join(legacyMedocDir, 'index.html'),
  '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/medocs/"><title>meDocs — Redirecting</title><script>location.replace("/medocs/" + location.search + location.hash);</script>',
  'utf-8',
);

// Subpath (/meide) -> meIDE Studio
console.log('[build-web] Assembling meIDE Studio into dist/meide...');
copyDir(sourceDist('meide'), path.join(distDir, 'meide'));

// Assemble 9 creative & document studios with standalone dist builds
const studioApps = [
  'me3d',
  'meaudio',
  'medeck',
  'medesign',
  'mefilm',
  'melight',
  'memotion',
  'mesheet',
  'mevector',
];

for (const studio of studioApps) {
  const appDist = sourceDist(studio);
  if (fs.existsSync(appDist)) {
    console.log(`[build-web] Assembling standalone ${studio} Studio into dist/${studio}...`);
    copyDir(appDist, path.join(distDir, studio));
  }
}

// Subpaths for remaining future lightweight studio shells
const additionalStudios = [
  'mecad',
  'metexture',
  'mematerial',
  'meani',
  'merea',
];

const launcherHtmlPath = path.join(distDir, 'index.html');
const launcherHtml = fs.readFileSync(launcherHtmlPath, 'utf-8');
// Publish the policy link even when the Launcher bundle comes from a released artifact.
fs.writeFileSync(
  launcherHtmlPath,
  launcherHtml
    .replace('</head>', `    <link rel="privacy-policy" href="/privacy/">
    <style>
      .site-privacy-link { padding: 12px 24px; text-align: center; background: #10151f; color: #b9d2ff; }
      .site-privacy-link a { text-decoration: underline; text-underline-offset: .22em; }
    </style>
  </head>`)
    .replace('</body>', `  <nav class="site-privacy-link" aria-label="Privacy"><a href="/privacy/">Privacy Policy <span lang="th">· นโยบายความเป็นส่วนตัว</span></a></nav>
  </body>`),
  'utf-8',
);
const rootPathedHtml = launcherHtml
  .replaceAll('src="./assets/', 'src="/assets/')
  .replaceAll('href="./assets/', 'href="/assets/')
  .replaceAll('href="./branding/', 'href="/branding/')
  .replaceAll('href="./manifest.webmanifest"', 'href="/manifest.webmanifest"')
  .replaceAll('content="./assets/', 'content="/assets/');

for (const studio of additionalStudios) {
  console.log(`[build-web] Assembling lightweight ${studio} shell into dist/${studio}...`);
  const studioDir = path.join(distDir, studio);
  fs.mkdirSync(studioDir, { recursive: true });
  fs.writeFileSync(path.join(studioDir, 'index.html'), rootPathedHtml, 'utf-8');
}

// Generate static /apps/<id>/index.html pages from catalog/v2.json for shareable product URLs
const catalogV2Path = path.join(rootDir, 'public', 'catalog', 'v2.json');
if (fs.existsSync(catalogV2Path)) {
  const catalogV2 = JSON.parse(fs.readFileSync(catalogV2Path, 'utf-8'));
  for (const product of catalogV2.products || []) {
    const appRouteDir = path.join(distDir, 'apps', product.id);
    fs.mkdirSync(appRouteDir, { recursive: true });
    const appHtml = rootPathedHtml.replace(
      /<title>me(?:Apps?|Crafts)<\/title>/,
      `<title>${product.id === "mecraft" ? "meApps" : product.name + " — meApps"}</title>`,
    );
    fs.writeFileSync(path.join(appRouteDir, 'index.html'), appHtml, 'utf-8');
  }
  console.log(`[build-web] Generated ${(catalogV2.products || []).length} static /apps/<id>/ routes.`);
  const legacyAppMedocDir = path.join(distDir, 'apps', 'medoc');
  fs.mkdirSync(legacyAppMedocDir, { recursive: true });
  fs.writeFileSync(
    path.join(legacyAppMedocDir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/apps/medocs/"><title>meDocs — Redirecting</title><script>location.replace("/apps/medocs/" + location.search + location.hash);</script>',
    'utf-8',
  );
}

// Generate unified 18-studio downloads portal with Home Page sanctuary aesthetic + ArtCraft card-table architecture
console.log('[build-web] Generating downloads portal HTML...');
execSync('node scripts/generate-downloads-portal.js', { cwd: rootDir, stdio: 'inherit' });

// Public assets if available (includes public/ios/source.json, public/ios/manifests/*, public/sw.js, public/branding/library/*)
const publicDir = path.join(rootDir, 'public');
if (fs.existsSync(publicDir)) {
  console.log('[build-web] Copying root public assets to dist...');
  copyDir(publicDir, distDir);
}

const iosManifestsDir = path.join(distDir, 'ios', 'manifests');
const iosManifestCount = fs.existsSync(iosManifestsDir)
  ? fs.readdirSync(iosManifestsDir).filter(f => f.endsWith('.plist')).length
  : 0;
const libraryArtDir = path.join(distDir, 'branding', 'library');
const libraryArtCount = fs.existsSync(libraryArtDir)
  ? fs.readdirSync(libraryArtDir).filter(f => !f.startsWith('.')).length
  : 0;

console.log('[build-web] Multi-app dist assembled:');
console.log(`  - /           -> Launcher Web Hub (${fs.existsSync(path.join(distDir, 'index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /auth/      -> Auth Relay (${fs.existsSync(path.join(distDir, 'auth/index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /desktop-auth/ -> Desktop PKCE Relay (${fs.existsSync(path.join(distDir, 'desktop-auth/index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /downloads/ -> Downloads Hub (${fs.existsSync(path.join(distDir, 'downloads/index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /updates/launcher/stable.json -> Launcher Auto-Updater Feed (${fs.existsSync(path.join(distDir, 'updates/launcher/stable.json')) ? 'OK' : 'MISSING'})`);
console.log(`  - /ios/source.json -> iOS AltStore/SideStore Source (${fs.existsSync(path.join(distDir, 'ios/source.json')) ? 'OK' : 'MISSING'})`);
console.log(`  - /ios/manifests/  -> iOS OTA Manifests (${fs.existsSync(iosManifestsDir) ? `OK (${iosManifestCount} plists)` : 'MISSING'})`);
console.log(`  - /sw.js      -> Service Worker (${fs.existsSync(path.join(distDir, 'sw.js')) ? 'OK' : 'MISSING'})`);
console.log(`  - /branding/library/ -> Library Cover Artworks (${fs.existsSync(libraryArtDir) ? `OK (${libraryArtCount} files)` : 'MISSING'})`);
console.log(`  - /mepdf/     -> mePDF Studio (${fs.existsSync(path.join(distDir, 'mepdf/index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /mephoto/ -> mePhoto Studio (${fs.existsSync(path.join(distDir, 'mephoto/index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /medrop/  -> meDrop Radial Converter (${fs.existsSync(path.join(distDir, 'medrop/index.html')) ? 'OK' : 'MISSING'})`);
console.log(`  - /medocs/  -> meDocs Studio (${fs.existsSync(path.join(distDir, 'medocs/index.html')) ? 'OK' : 'MISSING'})`);
console.log('[build-web] Done! Ready for Vercel deployment.');
} finally {
  fs.rmSync(artifactDir, { recursive: true, force: true });
}
