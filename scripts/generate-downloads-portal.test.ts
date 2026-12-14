import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../public/downloads/index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
if (!script) throw new Error('Download page script is missing');

// Portal now reads from /catalog/v2.json (not GitHub releases API directly).
// Elements start with static pre-rendered fallback (button is always visible).
async function load(catalogJson: unknown) {
  const elements = new Map<string, Record<string, any>>();
  for (const id of [
    'release-status', 'download-exe', 'release-meta', 'release-filename',
    'smartscreen-modal-overlay', 'btn-open-smartscreen', 'btn-close-smartscreen',
    'download-macos', 'macos-badge', 'download-linux', 'linux-badge',
    'btn-copy-ios-source', 'ios-source-url',
  ]) {
    elements.set(id, {
      hidden: false, // button is always visible (static fallback pre-rendered)
      href: id === 'download-exe'
        ? 'https://github.com/methastrategy/meCraft/releases/download/1.0.12/meCraft_1.0.12_x64-setup.exe'
        : 'https://github.com/methastrategy/meCraft/releases',
      textContent: id === 'ios-source-url'
        ? 'https://meapps.vercel.app/ios/source.json'
        : 'ดาวน์โหลดตัวติดตั้ง Windows 64 บิต',
      style: {},
      onclick: null,
      dataset: {},
    });
  }
  runInNewContext(script, {
    document: { getElementById: (id: string) => elements.get(id) },
    fetch: async () => ({ ok: true, json: async () => catalogJson }),
    AbortController,
    URL,
    setTimeout,
    clearTimeout,
  });
  await new Promise(resolve => setImmediate(resolve));
  return elements;
}

describe('public meCraft download page', () => {
  it('static fallback button remains active when catalog has no valid mecraft channel', async () => {
    // Catalog response without a valid mecraft windows channel
    const elements = await load({ products: [] });
    // Static pre-rendered button is always present (not hidden) — catch() fires, status preserved
    expect(elements.get('download-exe')?.hidden).toBe(false);
    // Static fallback href still points to the NSIS installer
    expect(elements.get('download-exe')?.href).toContain('meCraft_1.0.12_x64-setup.exe');
  });

  it('shows only a verified GitHub NSIS installer address from catalog', async () => {
    const url = 'https://github.com/methastrategy/meCraft/releases/download/1.0.12/meCraft_1.0.12_x64-setup.exe';
    const catalogV2 = {
      products: [{
        id: 'mecraft',
        channels: [{
          platform: 'windows',
          url,
          version: '1.0.12',
          sizeBytes: 95359872,
          sha256: '0f3b6ffdda050bf8ef498b89c964e59b8202623ca4f5112f8f21b269b38125a2',
        }]
      }]
    };
    const elements = await load(catalogV2);
    // After catalog fetch, button href updated to live URL
    expect(elements.get('download-exe')?.href).toBe(url);
    // Status updated with version
    expect(elements.get('release-status')?.textContent).toContain('1.0.12');
  });

  it('renders the Multi-Platform Distribution Grid for macOS, Linux, and iOS/Android', () => {
    expect(html).toContain('id="multi-platform-downloads"');
    // macOS (.dmg + Gatekeeper guide)
    expect(html).toContain('data-platform-card="macos"');
    expect(html).toContain('id="download-macos"');
    expect(html).toContain('.dmg');
    expect(html).toContain('Gatekeeper');
    expect(html).toContain('xattr -cr /Applications/meApps.app');
    // Linux (.AppImage / .deb + chmod +x note)
    expect(html).toContain('data-platform-card="linux"');
    expect(html).toContain('id="download-linux"');
    expect(html).toContain('.AppImage');
    expect(html).toContain('.deb');
    expect(html).toContain('chmod +x');
    // iOS & Android (PWA + AltStore / SideStore Source)
    expect(html).toContain('data-platform-card="mobile"');
    expect(html).toContain('https://meapps.vercel.app/ios/source.json');
    expect(html).toContain('altstore://source?url=https%3A%2F%2Fmeapps.vercel.app%2Fios%2Fsource.json');
    expect(html).toContain('sidestore://source?url=https%3A%2F%2Fmeapps.vercel.app%2Fios%2Fsource.json');
    expect(html).toContain('id="open-pwa-home"');
    expect(html).toContain('id="btn-copy-ios-source"');
  });

  it('hydrates verified macOS and Linux GitHub release channels from /catalog/v2.json', async () => {
    const macUrl = 'https://github.com/methastrategy/meApps/releases/download/1.15.1/meApps_1.15.1_universal.dmg';
    const linuxUrl = 'https://github.com/methastrategy/meApps/releases/download/1.15.1/meApps_1.15.1_amd64.AppImage';
    const elements = await load({
      products: [{
        id: 'mecraft',
        channels: [
          { platform: 'macos', url: macUrl, version: '1.15.1', arch: 'universal' },
          { platform: 'linux', url: linuxUrl, version: '1.15.1', arch: 'x64' },
        ],
      }],
    });
    expect(elements.get('download-macos')?.href).toBe(macUrl);
    expect(elements.get('macos-badge')?.textContent).toBe('v1.15.1 · universal');
    expect(elements.get('download-linux')?.href).toBe(linuxUrl);
    expect(elements.get('linux-badge')?.textContent).toBe('v1.15.1 · x64');
  });
});
