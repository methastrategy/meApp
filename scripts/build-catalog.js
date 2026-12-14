import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildIosFeeds } from './build-ios-feeds.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const VALID_SECTIONS = new Set(['studio', 'library']);
const VALID_CATEGORIES = new Set([
  'document',
  'photo',
  'vector',
  'video',
  'audio',
  'utility',
  'game',
  'mobile-app',
  'developer',
  'tools',
]);
const VALID_STATUSES = new Set(['active', 'preview', 'in-dev']);
const VALID_PLATFORMS = new Set(['web', 'windows', 'macos', 'linux', 'ios', 'android']);
const VALID_CHANNEL_TYPES = new Set([
  'web-app',
  'windows-msi',
  'windows-exe',
  'macos-dmg',
  'macos-pkg',
  'linux-appimage',
  'linux-deb',
  'app-store',
  'testflight',
  'ios-ipa',
  'ios-ota',
  'google-play',
  'android-apk',
  'archive-zip',
]);
const DIRECT_DOWNLOAD_TYPES = new Set([
  'windows-msi',
  'windows-exe',
  'macos-dmg',
  'macos-pkg',
  'linux-appimage',
  'linux-deb',
  'ios-ipa',
  'ios-ota',
  'android-apk',
  'archive-zip',
]);
const VALID_ARCHES = new Set(['x64', 'arm64', 'universal']);
const VALID_STABILITIES = new Set(['stable', 'preview']);
const MAX_PACKAGE_BYTES = 4 * 1024 * 1024 * 1024;
const ID_REGEX = /^[a-z0-9][a-z0-9-]{1,31}$/;
const SHA256_REGEX = /^[a-f0-9]{64}$/i;

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateCatalogRegistry(registry) {
  const errors = [];
  if (!registry || typeof registry !== 'object' || !Array.isArray(registry.products)) {
    return ['Registry must be an object with a products array'];
  }

  const seenIds = new Set();
  for (let i = 0; i < registry.products.length; i++) {
    const p = registry.products[i];
    const prefix = `products[${i}] (${p?.id ?? 'unknown'})`;

    if (!p || typeof p !== 'object') {
      errors.push(`${prefix}: product must be an object`);
      continue;
    }
    if (typeof p.id !== 'string' || !ID_REGEX.test(p.id)) {
      errors.push(`${prefix}: invalid id '${p.id}'`);
    } else if (seenIds.has(p.id)) {
      errors.push(`${prefix}: duplicate id '${p.id}'`);
    } else {
      seenIds.add(p.id);
    }

    if (typeof p.name !== 'string' || !p.name.trim()) {
      errors.push(`${prefix}: missing name`);
    }
    if (p.section !== undefined && !VALID_SECTIONS.has(p.section)) {
      errors.push(`${prefix}: invalid section '${p.section}'`);
    }
    if (!VALID_CATEGORIES.has(p.category)) {
      errors.push(`${prefix}: invalid category '${p.category}'`);
    }
    if (!VALID_STATUSES.has(p.status)) {
      errors.push(`${prefix}: invalid status '${p.status}'`);
    }
    for (const field of ['categoryLabel', 'tagline', 'description']) {
      if (!p[field] || typeof p[field].en !== 'string' || !p[field].en.trim() ||
          typeof p[field].th !== 'string' || !p[field].th.trim()) {
        errors.push(`${prefix}: missing ${field}.{en,th}`);
      }
    }
    if (!Array.isArray(p.channels)) {
      errors.push(`${prefix}: channels must be an array`);
      continue;
    }
    if (p.status === 'in-dev' && p.channels.length > 0) {
      errors.push(`${prefix}: in-dev products must not expose install/launch channels`);
    }

    for (let j = 0; j < p.channels.length; j++) {
      const ch = p.channels[j];
      const chPrefix = `${prefix}.channels[${j}]`;
      if (!ch || typeof ch !== 'object') {
        errors.push(`${chPrefix}: channel must be an object`);
        continue;
      }
      if (!VALID_PLATFORMS.has(ch.platform)) {
        errors.push(`${chPrefix}: invalid platform '${ch.platform}'`);
      }
      if (!VALID_CHANNEL_TYPES.has(ch.type)) {
        errors.push(`${chPrefix}: invalid type '${ch.type}'`);
      }
      if (!VALID_STABILITIES.has(ch.stability)) {
        errors.push(`${chPrefix}: invalid stability '${ch.stability}'`);
      }
      if (typeof ch.version !== 'string' || !ch.version.trim()) {
        errors.push(`${chPrefix}: missing version`);
      }
      try {
        if (!isHttpsUrl(ch.url)) {
          errors.push(`${chPrefix}: url must use https:// ('${ch.url}')`);
        }
      } catch {
        errors.push(`${chPrefix}: invalid url '${ch.url}'`);
      }

      if (ch.manifestUrl !== undefined && !isHttpsUrl(ch.manifestUrl)) {
        errors.push(`${chPrefix}: manifestUrl must use https:// ('${ch.manifestUrl}')`);
      }
      if (ch.mirrorUrls !== undefined) {
        if (!Array.isArray(ch.mirrorUrls) || ch.mirrorUrls.some(m => !isHttpsUrl(m))) {
          errors.push(`${chPrefix}: mirrorUrls must be an array of https:// URLs`);
        }
      }
      if (ch.type === 'ios-ota') {
        const effectiveBundleId = ch.bundleId || p.bundleId;
        if (typeof effectiveBundleId !== 'string' || !effectiveBundleId.trim()) {
          errors.push(`${chPrefix}: ios-ota requires bundleId on channel or product`);
        }
        if (ch.signed !== true && !ch.manifestUrl) {
          errors.push(`${chPrefix}: ios-ota requires signed: true or an explicit manifestUrl`);
        }
      }

      if (DIRECT_DOWNLOAD_TYPES.has(ch.type)) {
        if (!VALID_ARCHES.has(ch.arch)) {
          errors.push(`${chPrefix}: direct download requires valid arch ('${ch.arch}')`);
        }
        const allowExternalOmit = ch.externalMirror === true && ch.launcherManaged !== true && ch.type !== 'ios-ota';
        if (!allowExternalOmit || ch.sizeBytes !== undefined) {
          if (!Number.isSafeInteger(ch.sizeBytes) || ch.sizeBytes < 1 || ch.sizeBytes > MAX_PACKAGE_BYTES) {
            errors.push(`${chPrefix}: direct download requires valid sizeBytes (${ch.sizeBytes})`);
          }
        }
        if (!allowExternalOmit || ch.sha256 !== undefined) {
          if (typeof ch.sha256 !== 'string' || !SHA256_REGEX.test(ch.sha256)) {
            errors.push(`${chPrefix}: direct download requires 64-char hex sha256`);
          }
        }
      }
    }
  }

  return errors;
}

export function buildCatalogFiles({
  registryPath = path.join(rootDir, 'catalog', 'registry.json'),
  libraryPath = path.join(rootDir, 'catalog', 'library.json'),
  outDir = path.join(rootDir, 'public', 'catalog'),
  iosOutDir = path.join(rootDir, 'public', 'ios'),
} = {}) {
  const studioRegistry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const studioProducts = (studioRegistry.products ?? []).map(p => ({
    section: 'studio',
    ...p,
  }));

  let libraryProducts = [];
  if (libraryPath && fs.existsSync(libraryPath)) {
    const libraryRegistry = JSON.parse(fs.readFileSync(libraryPath, 'utf8'));
    libraryProducts = (libraryRegistry.products ?? []).map(p => ({
      section: 'library',
      ...p,
    }));
  }

  const registry = {
    products: [...studioProducts, ...libraryProducts],
  };
  const errors = validateCatalogRegistry(registry);
  if (errors.length > 0) {
    throw new Error(`Catalog validation failed:\n  - ${errors.join('\n  - ')}`);
  }

  const v2 = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    products: registry.products,
  };

  // Preserve v1.json compatibility for both meDocs and legacy Launchers (medoc Windows package)
  const v1Packages = [];
  for (const product of registry.products) {
    if (product.id !== 'medocs' && product.id !== 'medoc') continue;
    for (const ch of product.channels) {
      if (ch.platform === 'windows' && ch.type === 'windows-exe' && ch.launcherManaged) {
        const entry = {
          appId: product.id,
          platform: `windows-${ch.arch || 'x64'}`,
          version: ch.version,
          releaseTag: ch.releaseTag || `v${ch.version}`,
          url: ch.url,
          sizeBytes: ch.sizeBytes,
          sha256: ch.sha256,
        };
        v1Packages.push(entry);
        if (product.id === 'medocs') {
          v1Packages.push({ ...entry, appId: 'medoc' });
        }
      }
    }
  }

  const v1 = {
    schemaVersion: 1,
    packages: v1Packages,
  };

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'v2.json'), JSON.stringify(v2, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'v1.json'), JSON.stringify(v1, null, 2) + '\n', 'utf8');

  const iosFeeds = iosOutDir ? buildIosFeeds(v2, { outDir: iosOutDir }) : null;

  const isDefaultBuild =
    Boolean(libraryPath) &&
    path.resolve(libraryPath) === path.join(rootDir, 'catalog', 'library.json') &&
    path.resolve(outDir) === path.join(rootDir, 'public', 'catalog');

  if (isDefaultBuild) {
    const launcherDir = path.join(rootDir, 'launcher');
    const launcherLibraryPath = path.join(launcherDir, 'catalog', 'library.json');
    if (fs.existsSync(libraryPath) && fs.existsSync(path.dirname(launcherLibraryPath))) {
      fs.copyFileSync(libraryPath, launcherLibraryPath);
    }
    const launcherCatalogDir = path.join(launcherDir, 'public', 'catalog');
    fs.mkdirSync(launcherCatalogDir, { recursive: true });
    fs.copyFileSync(path.join(outDir, 'v2.json'), path.join(launcherCatalogDir, 'v2.json'));
    fs.copyFileSync(path.join(outDir, 'v1.json'), path.join(launcherCatalogDir, 'v1.json'));
    if (iosOutDir && fs.existsSync(path.join(iosOutDir, 'source.json'))) {
      const launcherIosDir = path.join(launcherDir, 'public', 'ios');
      fs.mkdirSync(launcherIosDir, { recursive: true });
      fs.copyFileSync(path.join(iosOutDir, 'source.json'), path.join(launcherIosDir, 'source.json'));
    }
  }

  return { v2, v1, iosFeeds };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const { v2, v1 } = buildCatalogFiles();
  console.log(`[build-catalog] Generated public/catalog/v2.json (${v2.products.length} products) and v1.json (${v1.packages.length} packages).`);
}
