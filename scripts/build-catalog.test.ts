import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { buildCatalogFiles, validateCatalogRegistry } from './build-catalog.js';
import { buildIosFeeds, escapeXml, generateOtaPlist } from './build-ios-feeds.js';
import {
  detectChannelFromFile,
  inspectIpaBuffer,
  normalizeDownloadUrl,
  parseXmlPlistKeys,
  slugifyId,
  upsertLibraryProduct,
} from './ingest-package.mjs';

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meapps-catalog-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const SAMPLE_SHA256 = 'a'.repeat(64);

function makeSampleProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sample-ios-game',
    section: 'library',
    name: 'Sample & Test Game',
    category: 'game',
    categoryLabel: { en: 'Game', th: 'เกม' },
    tagline: { en: 'Sample game', th: 'เกมตัวอย่าง' },
    description: { en: 'Sample iOS & Desktop game', th: 'เกมตัวอย่างสำหรับ iOS และเดสก์ท็อป' },
    status: 'active',
    version: '2.1.0',
    publisher: 'Community Dev',
    bundleId: 'com.example.samplegame',
    minOsVersion: '15.0',
    icon: 'mobile',
    accentColor: '#c5a45e',
    glowColor: 'rgba(197,164,94,0.3)',
    keywords: ['game', 'ios'],
    channels: [
      {
        platform: 'ios',
        type: 'ios-ota',
        stability: 'stable',
        version: '2.1.0',
        arch: 'arm64',
        url: 'https://cdn.example.com/ios/sample-2.1.0.ipa',
        sizeBytes: 2_500_000_000,
        sha256: SAMPLE_SHA256,
        signed: true,
        bundleId: 'com.example.samplegame',
      },
      {
        platform: 'macos',
        type: 'macos-dmg',
        stability: 'stable',
        version: '2.1.0',
        arch: 'universal',
        url: 'https://cdn.example.com/mac/sample-2.1.0.dmg',
        sizeBytes: 150_000_000,
        sha256: SAMPLE_SHA256,
      },
      {
        platform: 'linux',
        type: 'linux-appimage',
        stability: 'stable',
        version: '2.1.0',
        arch: 'x64',
        url: 'https://cdn.example.com/linux/sample-2.1.0.AppImage',
        sizeBytes: 120_000_000,
        sha256: SAMPLE_SHA256,
      },
    ],
    ...overrides,
  };
}

describe('Extended Catalog Schema & Merging', () => {
  it('accepts macOS, Linux, iOS OTA channels, game category, and up to 4GB package size', () => {
    const errors = validateCatalogRegistry({ products: [makeSampleProduct()] });
    expect(errors).toEqual([]);
  });

  it('rejects ios-ota without bundleId or signed flag', () => {
    const invalid = makeSampleProduct({
      bundleId: undefined,
      channels: [
        {
          platform: 'ios',
          type: 'ios-ota',
          stability: 'stable',
          version: '1.0.0',
          arch: 'arm64',
          url: 'https://cdn.example.com/unsigned.ipa',
          sizeBytes: 1024,
          sha256: SAMPLE_SHA256,
        },
      ],
    });
    const errors = validateCatalogRegistry({ products: [invalid] });
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });

  it('merges studio registry and library.json while keeping v1.json legacy-safe', () => {
    const tmp = makeTempDir();
    const registryPath = path.join(tmp, 'registry.json');
    const libraryPath = path.join(tmp, 'library.json');
    const outDir = path.join(tmp, 'catalog');
    const iosOutDir = path.join(tmp, 'ios');

    fs.writeFileSync(
      registryPath,
      JSON.stringify({
        products: [
          {
            id: 'medocs',
            name: 'meDocs Studio',
            category: 'document',
            categoryLabel: { en: 'Document', th: 'เอกสาร' },
            tagline: { en: 'Docs', th: 'เอกสาร' },
            description: { en: 'Docs studio', th: 'สตูดิโอเอกสาร' },
            status: 'active',
            version: '1.0.5',
            icon: 'docs',
            accentColor: '#c5a45e',
            glowColor: 'rgba(197,164,94,0.3)',
            keywords: ['docs'],
            channels: [
              {
                platform: 'windows',
                type: 'windows-exe',
                stability: 'stable',
                version: '1.0.5',
                arch: 'x64',
                url: 'https://github.com/methastrategy/meCraft/releases/download/v1.0.5/medocs.exe',
                sizeBytes: 1024,
                sha256: SAMPLE_SHA256,
                launcherManaged: true,
              },
            ],
          },
        ],
      }),
    );
    fs.writeFileSync(libraryPath, JSON.stringify({ products: [makeSampleProduct()] }));

    const { v2, v1, iosFeeds } = buildCatalogFiles({ registryPath, libraryPath, outDir, iosOutDir });
    expect(v2.products).toHaveLength(2);
    expect(v2.products[0].section).toBe('studio');
    expect(v2.products[1].section).toBe('library');
    expect(v1.packages.map((p: { appId: string }) => p.appId)).toEqual(['medocs', 'medoc']);
    expect(iosFeeds?.sourceJson.apps).toHaveLength(1);
    expect(fs.existsSync(path.join(iosOutDir, 'source.json'))).toBe(true);
    expect(fs.existsSync(path.join(iosOutDir, 'manifests', 'sample-ios-game.plist'))).toBe(true);
  });
});

describe('iOS Feeds & OTA Plist Generator', () => {
  it('escapes XML entities in OTA manifest.plist and skips unsigned IPAs', () => {
    const plist = generateOtaPlist({
      bundleId: 'com.example.app',
      version: '1.0.0',
      title: 'A & B <App>',
      ipaUrl: 'https://cdn.example.com/app.ipa?a=1&b=2',
      iconUrl: 'https://meapps.vercel.app/icons/icon-192.png',
    });
    expect(plist).toContain('A &amp; B &lt;App&gt;');
    expect(plist).toContain('https://cdn.example.com/app.ipa?a=1&amp;b=2');
    expect(escapeXml(`"test"`)).toBe('&quot;test&quot;');

    const tmp = makeTempDir();
    const unsignedProduct = makeSampleProduct({
      id: 'unsigned-app',
      channels: [
        {
          platform: 'ios',
          type: 'ios-ipa',
          stability: 'stable',
          version: '1.0.0',
          arch: 'arm64',
          url: 'https://cdn.example.com/unsigned.ipa',
          sizeBytes: 5000,
          sha256: SAMPLE_SHA256,
        },
      ],
    });
    const res = buildIosFeeds({ products: [unsignedProduct] }, { outDir: tmp });
    expect(res.sourceJson.apps).toHaveLength(1);
    expect(res.generatedManifests).toHaveLength(0);
    expect(fs.existsSync(path.join(tmp, 'manifests', 'unsigned-app.plist'))).toBe(false);
  });
});

describe('Package Ingest CLI Helpers', () => {
  it('detects platform and channel type from file extensions', () => {
    expect(detectChannelFromFile('/tmp/Game.ipa')?.type).toBe('ios-ipa');
    expect(detectChannelFromFile('/tmp/App.apk')?.type).toBe('android-apk');
    expect(detectChannelFromFile('/tmp/App.dmg')?.platform).toBe('macos');
    expect(detectChannelFromFile('/tmp/App.AppImage')?.type).toBe('linux-appimage');
    expect(detectChannelFromFile('/tmp/unknown.txt')).toBeNull();
    expect(slugifyId('My Cool Game v2!')).toBe('my-cool-game-v2');
  });

  it('extracts XML Info.plist metadata from an in-memory .ipa archive', async () => {
    const zip = new JSZip();
    zip.file(
      'Payload/Demo.app/Info.plist',
      `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.demo.ipa</string>
  <key>CFBundleDisplayName</key><string>Demo IPA</string>
  <key>CFBundleShortVersionString</key><string>3.4.5</string>
  <key>MinimumOSVersion</key><string>16.0</string>
</dict></plist>`,
    );
    zip.file('Payload/Demo.app/embedded.mobileprovision', 'stub');
    const buf = await zip.generateAsync({ type: 'nodebuffer' });

    const info = await inspectIpaBuffer(buf);
    expect(info.isBinaryPlist).toBe(false);
    expect(info.hasProvision).toBe(true);
    expect(info.bundleId).toBe('com.demo.ipa');
    expect(info.displayName).toBe('Demo IPA');
    expect(info.version).toBe('3.4.5');
    expect(info.minOsVersion).toBe('16.0');
    expect(parseXmlPlistKeys('not-a-plist')).toEqual({});
  });

  it('upserts channels on existing library products without overwriting other platforms', () => {
    const initial = { products: [makeSampleProduct()] };
    const winEntry = makeSampleProduct({
      channels: [
        {
          platform: 'windows',
          type: 'windows-exe',
          stability: 'stable',
          version: '2.2.0',
          arch: 'x64',
          url: 'https://cdn.example.com/win/sample-2.2.0.exe',
          sizeBytes: 9000,
          sha256: SAMPLE_SHA256,
        },
      ],
    });
    const updated = upsertLibraryProduct(initial, winEntry);
    expect(updated.products).toHaveLength(1);
    expect(updated.products[0].channels).toHaveLength(4);
  });

  it('allows externalMirror channels without sha256/sizeBytes and normalizes Dropbox links', () => {
    const mirrorProduct = makeSampleProduct({
      id: 'terraria-test',
      channels: [
        {
          platform: 'ios',
          type: 'ios-ipa',
          stability: 'preview',
          version: '1.4.4.9',
          arch: 'arm64',
          url: 'https://www.dropbox.com/scl/fi/abc/terraria.ipa?dl=1',
          externalMirror: true,
        },
      ],
    });
    expect(validateCatalogRegistry({ products: [mirrorProduct] })).toEqual([]);

    const dbx = normalizeDownloadUrl('https://www.dropbox.com/scl/fi/abc/terraria.ipa?dl=0');
    expect(dbx.url).toBe('https://www.dropbox.com/scl/fi/abc/terraria.ipa?dl=1');
    expect(dbx.warning).toBeNull();

    const discord = normalizeDownloadUrl('https://cdn.discordapp.com/attachments/1/2/terraria.ipa');
    expect(discord.warning).toContain('expire');
  });
});
