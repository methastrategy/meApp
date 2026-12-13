import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { validateCatalogRegistry } from './build-catalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const CATEGORY_LABELS = {
  game: { en: 'Game', th: 'เกม' },
  'mobile-app': { en: 'Mobile App', th: 'แอปมือถือ' },
  developer: { en: 'Developer', th: 'นักพัฒนา' },
  tools: { en: 'Tools', th: 'เครื่องมือ' },
  utility: { en: 'Utility', th: 'อรรถประโยชน์' },
  document: { en: 'Document', th: 'เอกสาร' },
  photo: { en: 'Photo & Color', th: 'ภาพและสี' },
  vector: { en: 'Vector', th: 'เวกเตอร์' },
  video: { en: 'Video', th: 'วิดีโอ' },
  audio: { en: 'Audio', th: 'เสียง' },
};

export function detectChannelFromFile(filePath) {
  const lower = path.basename(filePath).toLowerCase();
  if (lower.endsWith('.ipa')) {
    return { platform: 'ios', type: 'ios-ipa', arch: 'arm64', format: 'IPA', defaultCategory: 'mobile-app' };
  }
  if (lower.endsWith('.apk')) {
    return { platform: 'android', type: 'android-apk', arch: 'universal', format: 'APK', defaultCategory: 'mobile-app' };
  }
  if (lower.endsWith('.exe')) {
    return { platform: 'windows', type: 'windows-exe', arch: 'x64', format: 'EXE', defaultCategory: 'tools' };
  }
  if (lower.endsWith('.msi')) {
    return { platform: 'windows', type: 'windows-msi', arch: 'x64', format: 'MSI', defaultCategory: 'tools' };
  }
  if (lower.endsWith('.dmg')) {
    return { platform: 'macos', type: 'macos-dmg', arch: 'universal', format: 'DMG', defaultCategory: 'tools' };
  }
  if (lower.endsWith('.pkg')) {
    return { platform: 'macos', type: 'macos-pkg', arch: 'universal', format: 'PKG', defaultCategory: 'tools' };
  }
  if (lower.endsWith('.appimage')) {
    return { platform: 'linux', type: 'linux-appimage', arch: 'x64', format: 'AppImage', defaultCategory: 'tools' };
  }
  if (lower.endsWith('.deb')) {
    return { platform: 'linux', type: 'linux-deb', arch: 'x64', format: 'DEB', defaultCategory: 'tools' };
  }
  if (lower.endsWith('.zip')) {
    return { platform: 'windows', type: 'archive-zip', arch: 'x64', format: 'ZIP', defaultCategory: 'tools' };
  }
  return null;
}

export function slugifyId(input) {
  const cleaned = String(input ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '');
  return cleaned.length >= 2 ? cleaned : 'app-item';
}

export function parseXmlPlistKeys(xmlText) {
  if (typeof xmlText !== 'string' || !xmlText.includes('<plist')) {
    return {};
  }
  const readKey = key => {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<key>\\s*${escaped}\\s*</key>\\s*<string>([^<]*)</string>`, 'i');
    const m = re.exec(xmlText);
    return m ? m[1].trim() : undefined;
  };
  return {
    bundleId: readKey('CFBundleIdentifier'),
    displayName: readKey('CFBundleDisplayName') || readKey('CFBundleName'),
    version: readKey('CFBundleShortVersionString') || readKey('CFBundleVersion'),
    minOsVersion: readKey('MinimumOSVersion'),
  };
}

export async function inspectIpaBuffer(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const paths = Object.keys(zip.files);
  const plistPath = paths.find(p => /^Payload\/[^/]+\.app\/Info\.plist$/i.test(p));
  const hasProvision = paths.some(p => /^Payload\/[^/]+\.app\/embedded\.mobileprovision$/i.test(p));

  if (!plistPath) {
    return { isBinaryPlist: false, hasProvision };
  }

  const rawBytes = await zip.file(plistPath).async('uint8array');
  const header = Buffer.from(rawBytes.slice(0, 8)).toString('ascii');
  if (header.startsWith('bplist')) {
    return { isBinaryPlist: true, hasProvision, plistPath };
  }

  const xmlText = Buffer.from(rawBytes).toString('utf8');
  return {
    isBinaryPlist: false,
    hasProvision,
    plistPath,
    ...parseXmlPlistKeys(xmlText),
  };
}

export function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export function upsertLibraryProduct(libraryData, entry) {
  const products = Array.isArray(libraryData?.products) ? [...libraryData.products] : [];
  const existingIndex = products.findIndex(p => p.id === entry.id);

  if (existingIndex === -1) {
    products.push(entry);
    return { products };
  }

  const existing = { ...products[existingIndex] };
  const existingChannels = Array.isArray(existing.channels) ? [...existing.channels] : [];
  for (const newCh of entry.channels) {
    const chIdx = existingChannels.findIndex(
      ch => ch.platform === newCh.platform && ch.type === newCh.type && (ch.arch || 'universal') === (newCh.arch || 'universal'),
    );
    if (chIdx === -1) {
      existingChannels.push(newCh);
    } else {
      existingChannels[chIdx] = newCh;
    }
  }

  const formats = new Set([...(existing.supportedFormats ?? []), ...(entry.supportedFormats ?? [])]);
  products[existingIndex] = {
    ...existing,
    version: entry.version || existing.version,
    publisher: entry.publisher || existing.publisher,
    bundleId: entry.bundleId || existing.bundleId,
    minOsVersion: entry.minOsVersion || existing.minOsVersion,
    supportedFormats: Array.from(formats),
    channels: existingChannels,
  };

  return { products };
}

export function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--signed') {
      args.signed = true;
    } else if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--link-only') {
      args.linkOnly = true;
    } else if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

export function normalizeDownloadUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();
  let warning = null;
  if (host === 'www.dropbox.com' || host === 'dropbox.com') {
    parsed.searchParams.set('dl', '1');
  } else if (host === 'cdn.discordapp.com' || host === 'media.discordapp.net') {
    warning =
      'Discord CDN URLs expire after ~24 hours. Upload to Cloudflare R2 or Dropbox (?dl=1) for permanent links.';
  }
  return { url: parsed.toString(), warning };
}

function printHelp() {
  console.log(`meApps Package Ingest CLI

Usage:
  npm run ingest -- --file <path> --url <https-download-url> [options]
  npm run ingest -- --link-only --url <https-download-url> --name <title> [options]

Options:
  --file <path>         Local .ipa, .apk, .exe, .msi, .dmg, .pkg, .AppImage, .deb, or .zip
  --link-only           Register an external HTTPS download link (e.g. Dropbox) without a local file
  --url <https-url>     Public HTTPS download URL (R2, Dropbox, or mirror). Dropbox ?dl=0 auto-converts to ?dl=1
  --id <slug>           Product ID (2-32 chars, lowercase alphanumeric + '-')
  --name <title>        Display name (auto-detected from .ipa XML Info.plist or filename)
  --version <ver>       Package version (default: 1.0.0 or Info.plist version)
  --category <cat>      Category: game | mobile-app | tools | developer | utility | document | photo | vector | video | audio
  --publisher <name>    Developer / Publisher name
  --arch <arch>         x64 | arm64 | universal (auto-detected by extension)
  --min-os <ver>        Minimum OS version (e.g., 15.0)
  --signed              Mark .ipa as signed for direct itms-services:// OTA install
  --r2-bucket <name>    Cloudflare R2 bucket name for suggested upload command (default: meapps-cdn)
  --library <path>      Target library JSON (default: catalog/library.json)
  --dry-run             Inspect and print resulting JSON without writing catalog/library.json
  --help, -h            Show this help message
`);
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const isLinkOnly = Boolean(args.linkOnly || (!args.file && args.url));
  if (!isLinkOnly && (!args.file || typeof args.file !== 'string')) {
    printHelp();
    process.exitCode = 1;
    return;
  }

  let filePath = null;
  let detected = null;
  let stat = null;
  let sha256 = null;
  let ipaMeta = {};

  if (isLinkOnly) {
    if (!args.url || typeof args.url !== 'string') {
      throw new Error('Missing --url <https-download-url> for --link-only mode.');
    }
    const parsedUrl = new URL(args.url);
    detected = detectChannelFromFile(parsedUrl.pathname);
    if (!detected) {
      throw new Error('Could not detect package type from URL extension (.ipa, .apk, .exe, .dmg, .AppImage, .deb, .zip).');
    }
  } else {
    filePath = path.resolve(args.file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    detected = detectChannelFromFile(filePath);
    if (!detected) {
      throw new Error(`Unsupported file extension: ${path.basename(filePath)}`);
    }
    stat = fs.statSync(filePath);
    sha256 = await computeFileSha256(filePath);
    if (detected.platform === 'ios') {
      const buf = fs.readFileSync(filePath);
      ipaMeta = await inspectIpaBuffer(buf);
      if (ipaMeta.isBinaryPlist) {
        console.log('[ingest] Binary Info.plist detected inside .ipa; pass --name / --version / --id if filename differs.');
      }
    }
  }

  const baseName = filePath
    ? path.basename(filePath, path.extname(filePath))
    : path.basename(new URL(args.url).pathname, path.extname(new URL(args.url).pathname));
  const name = args.name || ipaMeta.displayName || baseName;
  const id = slugifyId(args.id || name);
  const version = String(args.version || ipaMeta.version || '1.0.0');
  const category = args.category || detected.defaultCategory;
  const categoryLabel = CATEGORY_LABELS[category] || CATEGORY_LABELS.tools;
  const arch = args.arch || detected.arch;
  const minOsVersion = args['min-os'] || ipaMeta.minOsVersion;
  const bucket = args['r2-bucket'] || 'meapps-cdn';
  const r2Key = `${detected.platform}/${id}/${version}/${filePath ? path.basename(filePath) : `${id}.${detected.format.toLowerCase()}`}`;
  const rawUrl =
    args.url ||
    (args.dryRun ? `https://cdn.meapps.example/${r2Key}` : '');

  if (!rawUrl) {
    throw new Error('Missing --url <https-download-url> (or pass --dry-run to preview without writing).');
  }
  const normalized = normalizeDownloadUrl(rawUrl);
  if (normalized.warning) {
    console.warn(`[ingest] Warning: ${normalized.warning}`);
  }
  const url = normalized.url;

  const channelType = args.signed && detected.type === 'ios-ipa' ? 'ios-ota' : detected.type;
  const channel = {
    platform: detected.platform,
    type: channelType,
    stability: 'stable',
    version,
    arch,
    url,
    ...(isLinkOnly ? { externalMirror: true } : { sizeBytes: stat.size, sha256 }),
    ...(args.signed ? { signed: true } : {}),
    ...(ipaMeta.bundleId ? { bundleId: ipaMeta.bundleId } : {}),
  };

  const product = {
    id,
    section: 'library',
    name,
    category,
    categoryLabel,
    tagline: {
      en: `${name} (${detected.format} v${version})`,
      th: `${name} (${detected.format} v${version})`,
    },
    description: {
      en: `${name} v${version} verified package for ${detected.platform}.`,
      th: `${name} v${version} แพ็กเกจตรวจสอบแล้วสำหรับ ${detected.platform}`,
    },
    status: 'active',
    version,
    ...(args.publisher ? { publisher: args.publisher } : {}),
    ...(ipaMeta.bundleId ? { bundleId: ipaMeta.bundleId } : {}),
    ...(minOsVersion ? { minOsVersion } : {}),
    icon: detected.platform === 'ios' || detected.platform === 'android' ? 'mobile' : 'utility',
    accentColor: '#c5a45e',
    glowColor: 'rgba(197,164,94,0.3)',
    keywords: [id, detected.platform, detected.format.toLowerCase(), category],
    supportedFormats: [detected.format],
    channels: [channel],
  };

  const libraryPath = path.resolve(args.library || path.join(rootDir, 'catalog', 'library.json'));
  const current = fs.existsSync(libraryPath)
    ? JSON.parse(fs.readFileSync(libraryPath, 'utf8'))
    : { products: [] };
  const updated = upsertLibraryProduct(current, product);
  const errors = validateCatalogRegistry(updated);
  if (errors.length > 0) {
    throw new Error(`Validation failed:\n  - ${errors.join('\n  - ')}`);
  }

  if (filePath) {
    console.log(`[ingest] File: ${path.basename(filePath)} (${stat.size} bytes)`);
    console.log(`[ingest] SHA-256: ${sha256}`);
    console.log(`[ingest] R2 Upload Command:\n  npx wrangler r2 object put ${bucket}/${r2Key} --file "${filePath}"`);
  } else {
    console.log(`[ingest] Link-only mirror URL: ${url}`);
  }
  if (ipaMeta.bundleId) console.log(`[ingest] Bundle ID: ${ipaMeta.bundleId}`);

  if (args.dryRun) {
    console.log('[ingest] Dry run — catalog/library.json not modified:\n' + JSON.stringify(product, null, 2));
    return;
  }

  fs.mkdirSync(path.dirname(libraryPath), { recursive: true });
  fs.writeFileSync(libraryPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  console.log(`[ingest] Updated ${libraryPath}. Run 'npm run build:catalog' to regenerate public feeds.`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  runCli().catch(err => {
    console.error(`[ingest] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
