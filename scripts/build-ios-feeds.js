import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

export const DEFAULT_BASE_URL = 'https://meapps.vercel.app';

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolvePublicUrl(assetPath, baseUrl = DEFAULT_BASE_URL) {
  if (!assetPath || typeof assetPath !== 'string') {
    return `${baseUrl}/icons/icon-512.png`;
  }
  if (/^https:\/\//i.test(assetPath)) {
    return assetPath;
  }
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${cleanBase}${cleanPath}`;
}

export function generateOtaPlist({
  bundleId,
  version,
  title,
  ipaUrl,
  iconUrl,
  fullSizeIconUrl,
}) {
  const safeBundleId = escapeXml(bundleId);
  const safeVersion = escapeXml(version);
  const safeTitle = escapeXml(title);
  const safeIpaUrl = escapeXml(ipaUrl);
  const safeIconUrl = escapeXml(iconUrl);
  const safeFullIconUrl = escapeXml(fullSizeIconUrl || iconUrl);

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>items</key>
  <array>
    <dict>
      <key>assets</key>
      <array>
        <dict>
          <key>kind</key>
          <string>software-package</string>
          <key>url</key>
          <string>${safeIpaUrl}</string>
        </dict>
        <dict>
          <key>kind</key>
          <string>display-image</string>
          <key>url</key>
          <string>${safeIconUrl}</string>
        </dict>
        <dict>
          <key>kind</key>
          <string>full-size-image</string>
          <key>url</key>
          <string>${safeFullIconUrl}</string>
        </dict>
      </array>
      <key>metadata</key>
      <dict>
        <key>bundle-identifier</key>
        <string>${safeBundleId}</string>
        <key>bundle-version</key>
        <string>${safeVersion}</string>
        <key>kind</key>
        <string>software</string>
        <key>title</key>
        <string>${safeTitle}</string>
      </dict>
    </dict>
  </array>
</dict>
</plist>
`;
}

export function buildIosFeeds(
  catalogV2,
  {
    outDir = path.join(rootDir, 'public', 'ios'),
    baseUrl = DEFAULT_BASE_URL,
  } = {},
) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const manifestsDir = path.join(outDir, 'manifests');
  fs.mkdirSync(manifestsDir, { recursive: true });

  const sourceApps = [];
  const generatedManifests = [];
  const generatedAt = catalogV2?.generatedAt || new Date().toISOString();

  for (const product of catalogV2?.products ?? []) {
    const iosChannels = (product.channels ?? []).filter(
      ch => ch.platform === 'ios' && (ch.type === 'ios-ipa' || ch.type === 'ios-ota'),
    );
    if (iosChannels.length === 0) continue;

    const bundleId =
      iosChannels.find(ch => ch.bundleId)?.bundleId ||
      product.bundleId ||
      `app.meapps.library.${product.id}`;

    const iconURL = resolvePublicUrl(product.image || '/icons/icon-512.png', cleanBase);
    const versions = iosChannels.map(ch => ({
      version: ch.version,
      date: generatedAt,
      size: ch.sizeBytes ?? 0,
      downloadURL: ch.url,
      ...(ch.sha256 ? { sha256: ch.sha256 } : {}),
      minOSVersion: product.minOsVersion || '14.0',
      localizedDescription: product.tagline?.en || product.description?.en || product.name,
    }));

    sourceApps.push({
      name: product.name,
      bundleIdentifier: bundleId,
      developerName: product.publisher || 'meApps Community',
      subtitle: product.tagline?.en || '',
      localizedDescription: product.description?.en || product.tagline?.en || product.name,
      iconURL,
      tintColor: product.accentColor || '#c5a45e',
      versions,
      appPermissions: {
        entitlements: [],
        privacy: {},
      },
    });

    const signedChannel =
      iosChannels.find(ch => ch.type === 'ios-ota' && ch.stability === 'stable') ||
      iosChannels.find(ch => ch.signed === true && ch.stability === 'stable') ||
      iosChannels.find(ch => ch.type === 'ios-ota' || ch.signed === true);

    if (signedChannel && (signedChannel.bundleId || product.bundleId)) {
      const plistBundleId = signedChannel.bundleId || product.bundleId;
      const plistXml = generateOtaPlist({
        bundleId: plistBundleId,
        version: signedChannel.version,
        title: product.name,
        ipaUrl: signedChannel.url,
        iconUrl: `${cleanBase}/icons/icon-192.png`,
        fullSizeIconUrl: `${cleanBase}/icons/icon-512.png`,
      });
      const plistFile = `${product.id}.plist`;
      fs.writeFileSync(path.join(manifestsDir, plistFile), plistXml, 'utf8');
      generatedManifests.push({
        id: product.id,
        bundleId: plistBundleId,
        file: plistFile,
        itmsUrl: `itms-services://?action=download-manifest&url=${encodeURIComponent(`${cleanBase}/ios/manifests/${plistFile}`)}`,
      });
    }
  }

  const sourceJson = {
    name: 'meApps iOS Library',
    identifier: 'app.meapps.ios.source',
    subtitle: 'Curated iOS IPA & Studio Library from meApps',
    description: 'Verified iOS packages for AltStore, SideStore, TrollStore, and Feather.',
    iconURL: `${cleanBase}/icons/icon-512.png`,
    headerURL: `${cleanBase}/branding/mecraft-suite-wide.webp`,
    website: cleanBase,
    sourceURL: `${cleanBase}/ios/source.json`,
    tintColor: '#c5a45e',
    apps: sourceApps,
  };

  fs.writeFileSync(path.join(outDir, 'source.json'), JSON.stringify(sourceJson, null, 2) + '\n', 'utf8');

  return {
    sourceJson,
    generatedManifests,
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const v2Path = path.join(rootDir, 'public', 'catalog', 'v2.json');
  const catalogV2 = JSON.parse(fs.readFileSync(v2Path, 'utf8'));
  const { sourceJson, generatedManifests } = buildIosFeeds(catalogV2);
  console.log(
    `[build-ios-feeds] Generated public/ios/source.json (${sourceJson.apps.length} iOS apps) and ${generatedManifests.length} OTA plist manifests.`,
  );
}
