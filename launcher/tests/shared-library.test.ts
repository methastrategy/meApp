import launcherPackage from '../package.json';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-ignore JS build script without .d.ts
import { buildCatalogFiles, validateCatalogRegistry } from '../scripts/build-catalog.js';
import { setupMockDom } from '../packages/studio-shell/tests/mock-dom';
import { MeCraftsPortal } from '../src/main';
import { formatLauncherVersion } from '../src/launcher-updater';
import { parseMeDocCatalog } from '../src/medoc-package';
import {
  CATALOG_V2_CACHE_KEY,
  detectClientPlatform,
  fetchCatalogV2,
  filterCatalogProducts,
  getIosInstallLinks,
  getMeDocPackageFromCatalogV2,
  getRecommendedChannel,
  parseCatalogV2,
  parseProductRoute,
  type CatalogChannel,
  type CatalogProduct,
} from '../src/catalog';
import {
  renderCatalogProductCard,
  renderHomeScreenGuideModal,
  renderIosInstallSheetModal,
  renderMobileBottomNav,
  renderProductDetailView,
  renderSharedFilterControls,
} from '../src/product-library-ui';

afterEach(() => vi.unstubAllGlobals());

describe('Shared Product Catalog v2 & Build Validation', () => {
  it('validates real catalog/registry.json and emits v2 + v1 compatible with legacy reader', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mecraft-cat-'));
    try {
      const { v2, v1 } = buildCatalogFiles({ outDir: tmpDir });
      expect(v2.schemaVersion).toBe(2);
      expect(v2.products.length).toBeGreaterThanOrEqual(18);
      expect(v2.products.some((p: CatalogProduct) => p.id === 'mecraft')).toBe(true);
      expect(v2.products.some((p: CatalogProduct) => p.id === 'medocs')).toBe(true);

      // Legacy v1 reader must still parse v1.json cleanly (both medocs and legacy medoc alias)
      const parsedV1 = parseMeDocCatalog(v1);
      expect(parsedV1).not.toBeNull();
      const managed = v2.products.find((product: CatalogProduct) => product.id === 'medocs')?.channels.find((channel: CatalogChannel) => channel.launcherManaged);
      expect(managed).toBeDefined();
      expect(parsedV1).toMatchObject({ version: managed!.version, sizeBytes: managed!.sizeBytes, sha256: managed!.sha256 });
      expect(v1.packages.some((pkg: any) => pkg.appId === 'medoc')).toBe(true);
      expect(v1.packages.some((pkg: any) => pkg.appId === 'medocs')).toBe(true);

      // v2 reader must parse v2.json cleanly
      const parsedV2 = parseCatalogV2(JSON.parse(fs.readFileSync(path.join(tmpDir, 'v2.json'), 'utf8')));
      expect(parsedV2).not.toBeNull();
      expect(getMeDocPackageFromCatalogV2(parsedV2)).toEqual(parsedV1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects duplicate ids, non-https urls, missing package metadata, and channels on in-dev apps', () => {
    const validProduct = {
      id: 'medoc',
      name: 'meDoc',
      category: 'document',
      categoryLabel: { en: 'Document', th: 'เอกสาร' },
      tagline: { en: 'Doc', th: 'เอกสาร' },
      description: { en: 'Desc', th: 'คำอธิบาย' },
      status: 'active',
      version: '1.0.4',
      channels: [
        {
          platform: 'windows',
          type: 'windows-exe',
          stability: 'stable',
          version: '1.0.4',
          arch: 'x64',
          url: 'https://github.com/methastrategy/meCraft/releases/download/v1.0.4/medoc.exe',
          sizeBytes: 103988736,
          sha256: 'a'.repeat(64),
        },
      ],
    };

    expect(validateCatalogRegistry({ products: [validProduct, validProduct] }).length).toBeGreaterThan(0);

    const httpUrl = {
      ...validProduct,
      channels: [{ ...validProduct.channels[0], url: 'http://example.com/medoc.exe' }],
    };
    expect(validateCatalogRegistry({ products: [httpUrl] }).length).toBeGreaterThan(0);

    const missingHash = {
      ...validProduct,
      channels: [{ ...validProduct.channels[0], sha256: 'short' }],
    };
    expect(validateCatalogRegistry({ products: [missingHash] }).length).toBeGreaterThan(0);

    const inDevWithChannel = {
      ...validProduct,
      id: 'mecad',
      status: 'in-dev',
    };
    expect(validateCatalogRegistry({ products: [inDevWithChannel] }).length).toBeGreaterThan(0);
  });

  it('caches verified v2 catalog and falls back offline, or returns null when uncached', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });

    const v2Sample = {
      schemaVersion: 2,
      products: [
        {
          id: 'medoc',
          name: 'meDoc',
          category: 'document',
          categoryLabel: { en: 'Document', th: 'เอกสาร' },
          tagline: { en: 'Doc', th: 'เอกสาร' },
          description: { en: 'Desc', th: 'คำอธิบาย' },
          status: 'active',
          version: '1.0.4',
          icon: 'medoc',
          accentColor: '#0d9488',
          glowColor: 'rgba(13,148,136,0.3)',
          keywords: ['doc'],
          channels: [
            {
              platform: 'web',
              type: 'web-app',
              stability: 'stable',
              version: '1.0.4',
              url: 'https://meapps.vercel.app/medoc/',
            },
          ],
        },
      ],
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(v2Sample)))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);

    const online = await fetchCatalogV2('https://meapps.vercel.app/catalog/v2.json');
    expect(online.fromCache).toBe(false);
    expect(online.catalog?.products.length).toBe(1);
    expect(store.has(CATALOG_V2_CACHE_KEY)).toBe(true);

    const offlineCached = await fetchCatalogV2('https://meapps.vercel.app/catalog/v2.json');
    expect(offlineCached.fromCache).toBe(true);
    expect(offlineCached.catalog?.products[0].id).toBe('medoc');

    store.clear();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const offlineUncached = await fetchCatalogV2('https://meapps.vercel.app/catalog/v2.json');
    expect(offlineUncached.catalog).toBeNull();
    expect(offlineUncached.fromCache).toBe(false);
  });

  it('filters products by query, category, platform, and status', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mecraft-cat-filter-'));
    try {
      const { v2 } = buildCatalogFiles({ outDir: tmpDir });
      expect(filterCatalogProducts(v2.products, { query: 'mecraft-hub' }).some(p => p.id === 'mecraft')).toBe(false);
      expect(filterCatalogProducts(v2.products, { query: 'medocs' }).map(p => p.id)).toContain('medocs');
      expect(filterCatalogProducts(v2.products, { platform: 'windows' }).every(p => p.channels.some(c => c.platform === 'windows'))).toBe(true);
      expect(filterCatalogProducts(v2.products, { status: 'in-dev' }).every(p => p.status === 'in-dev')).toBe(true);
      expect(filterCatalogProducts(v2.products, { category: 'photo' }).every(p => p.category === 'photo')).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('detects platform and recommends matching channel without hiding others', () => {
    expect(detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios');
    expect(detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('android');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mecraft-cat-rec-'));
    try {
      const { v2 } = buildCatalogFiles({ outDir: tmpDir });
      const medoc = v2.products.find((p: CatalogProduct) => p.id === 'medocs')!;
      expect(getRecommendedChannel(medoc, 'windows')?.type).toBe('windows-exe');
      expect(getRecommendedChannel(medoc, 'ios')?.type).toBe('web-app');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('parses /apps/<id>/ routes and renders detail & home screen UI cleanly', () => {
    expect(parseProductRoute('/apps/medocs/')).toBe('medocs');
    expect(parseProductRoute('/apps/medoc/')).toBe('medocs');
    expect(parseProductRoute('/apps/mecraft')).toBe('mecraft');
    expect(parseProductRoute('/apps/bad/path')).toBeNull();
    expect(parseProductRoute('/')).toBeNull();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mecraft-cat-ui-'));
    try {
      const { v2 } = buildCatalogFiles({ outDir: tmpDir });
      const medoc = v2.products.find((p: CatalogProduct) => p.id === 'medocs')!;
      const mecad = v2.products.find((p: CatalogProduct) => p.id === 'mecad')!;

      const webCard = renderCatalogProductCard(medoc, { lang: 'th', isDesktop: false });
      expect(webCard).toContain('/apps/medocs/');
      expect(webCard).toContain('เพิ่มไปยังหน้าจอโฮม');

      const inDevDetail = renderProductDetailView(mecad, { lang: 'th', isDesktop: false });
      expect(inDevDetail).toContain('กำลังพัฒนา');
      expect(inDevDetail).toContain('shared-indev-notice');
      expect(inDevDetail).not.toContain('detail-channel-card');

      const medocDetail = renderProductDetailView(medoc, { lang: 'th', isDesktop: true, localStatus: { installed: true, version: '1.0.4', exePath: 'C:\\meCraft\\medocs-1.0.4.exe' }, meDocAction: 'open' });
      expect(medocDetail).toContain('เปิด meDocs');
      const managed = medoc.channels.find((channel: CatalogChannel) => channel.launcherManaged)!;
      const installer = medoc.channels.find((channel: CatalogChannel) => channel.platform === 'windows' && !channel.launcherManaged)!;
      expect(medocDetail).toContain(managed.sha256);
      expect(medocDetail).not.toContain(installer.url);
      const webDetail = renderProductDetailView(medoc, { lang: 'th', isDesktop: false });
      expect(webDetail).toContain(installer.url);
      expect(webDetail).toContain('href="https://medocument.vercel.app/"');
      expect(webDetail).not.toContain(managed.url);

      const retryDetail = renderProductDetailView(medoc, { lang: 'th', isDesktop: true, localStatus: { installed: false }, meDocAction: 'retry' });
      expect(retryDetail).toContain('ลองใหม่');

      const updateDetail = renderProductDetailView(medoc, { lang: 'th', isDesktop: true, localStatus: { installed: true, version: '1.0.3' }, meDocAction: 'update' });
      expect(updateDetail).toContain('อัปเดต meDocs');
      expect(updateDetail).toContain('เปิด meDocs');

      const guide = renderHomeScreenGuideModal(true, 'th');
      expect(guide).toContain('iPhone / iPad (Safari)');
      expect(guide).toContain('Android (Chrome)');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps MeCraftsPortal search, filter pills, detail navigation, and desktop card buttons working', () => {
    const { doc, win } = setupMockDom();
    const appDiv = doc.createElement('div');
    appDiv.id = 'app';
    doc.body.appendChild(appDiv);
    delete (win as any).__TAURI_INTERNALS__;
    delete (globalThis as any).__TAURI_INTERNALS__;
    win.location.hostname = 'meapps.vercel.app';
    win.location.pathname = '/';
    win.location.search = '?mode=web';
    win.history = { pushState: vi.fn(), replaceState: vi.fn() };
    new MeCraftsPortal();

    expect(doc.getElementById('web-shared-catalog-grid')?.querySelector('[data-product-id="mecraft"]')).toBeNull();

    expect(doc.querySelector('.hero-pill')?.textContent).toContain('19 Studios');
    expect(doc.querySelector('.hero-cta-secondary')?.getAttribute('href')).toBe('#shared-product-library');

    // Web search filters #web-shared-catalog-grid without duplicating #btn-lang listeners
    const searchInput = doc.getElementById('apps-search') as HTMLInputElement;
    expect(searchInput).not.toBeNull();
    searchInput.value = 'med';
    searchInput.dispatchEvent({ type: 'input' } as unknown as Event);
    searchInput.value = 'medocs';
    searchInput.dispatchEvent({ type: 'input' } as unknown as Event);

    const webGrid = doc.getElementById('web-shared-catalog-grid')!;
    const cardsAfterSearch = webGrid.querySelectorAll('.shared-product-card');
    expect(cardsAfterSearch.length).toBe(1);
    expect(cardsAfterSearch[0].getAttribute('data-product-id')).toBe('medocs');

    // Language toggle still switches once (not duplicated by search input)
    const langBtnBefore = doc.getElementById('btn-lang')!;
    const initialLangText = langBtnBefore.textContent;
    langBtnBefore.click();
    expect(doc.getElementById('btn-lang')!.textContent).not.toBe(initialLangText);

    // Clicking product detail link navigates to detail view and back link returns
    const detailLink = doc.getElementById('web-shared-catalog-grid')!.querySelector('[data-product-link="medocs"]') as HTMLAnchorElement;
    expect(detailLink).not.toBeNull();
    detailLink.click();
    expect(doc.getElementById('detail-product-title')?.textContent).toBe('meDocs');
    (doc.querySelector('[data-back-to-library="true"]') as HTMLAnchorElement).click();
    expect(doc.getElementById('web-shared-catalog-grid')).not.toBeNull();

    // Clear search and click top .filter-pill -> syncs #web-shared-catalog-grid
    const resetSearch = doc.getElementById('apps-search') as HTMLInputElement;
    resetSearch.value = '';
    resetSearch.dispatchEvent({ type: 'input' } as unknown as Event);
    const photoPill = Array.from(doc.querySelectorAll('[data-lib-cat]')).find((el: any) => el.getAttribute('data-lib-cat') === 'photo') as HTMLButtonElement;
    photoPill.click();
    const photoCards = Array.from(doc.getElementById('web-shared-catalog-grid')!.querySelectorAll('.shared-product-card')) as Element[];
    expect(photoCards.length).toBeGreaterThan(0);
    expect(photoCards.some(c => c.getAttribute('data-product-id') === 'medocs')).toBe(false);

    // Desktop mode: search keeps card detail buttons alive
    const desktopDom = setupMockDom();
    const desktopApp = desktopDom.doc.createElement('div');
    desktopApp.id = 'app';
    desktopDom.doc.body.appendChild(desktopApp);
    (desktopDom.win as any).__TAURI_INTERNALS__ = {
      invoke: vi.fn().mockResolvedValue(null),
      transformCallback: vi.fn(),
    };
    desktopDom.win.location.search = '?skipSteam=1';
    desktopDom.win.history = { pushState: vi.fn(), replaceState: vi.fn() };
    const desktopPortal = new MeCraftsPortal();
    const cards = () => Array.from(desktopDom.doc.getElementById('ws-shared-catalog-grid')!.querySelectorAll('.shared-product-card')) as Element[];
    const tab = (id: string) => desktopDom.doc.querySelector(`[data-lib-tab="${id}"]`) as HTMLButtonElement;
    const cardIds = () => cards().map(card => card.getAttribute('data-product-id'));
    expect(desktopDom.doc.querySelector('.ws-titlebar-text')?.textContent).toBe(`meApps (${formatLauncherVersion(launcherPackage.version)})`);
    expect(desktopDom.doc.querySelector('.ws-sidebar-version')?.textContent).toContain(`v${formatLauncherVersion(launcherPackage.version)}`);
    const legacyHiddenGrid = desktopDom.doc.getElementById('ws-library-grid');
    expect(legacyHiddenGrid?.hasAttribute('hidden')).toBe(true);
    expect(legacyHiddenGrid?.classList.contains('ws-legacy-compat-hidden')).toBe(true);
    expect(legacyHiddenGrid?.getAttribute('style')).toBeNull();
    expect(desktopDom.doc.body.innerHTML).not.toContain('OFFICIAL SUITE');
    expect(desktopDom.doc.body.innerHTML).toMatch(/id="ws-file-input"[^>]*\bhidden/);
    expect(cardIds()).not.toContain('mecraft');
    expect(tab('all').textContent).toContain(`(${cards().length})`);
    (desktopPortal as any).meDocStatus = { installed: true, version: '1.0.5' };
    tab('installed').click();
    expect(cardIds()).toEqual(['medocs']);
    expect(cards()[0].textContent).toContain('v1.0.5');
    tab('available').click();
    expect(cardIds().sort()).toEqual(['medocs', 'medrop', 'meide', 'mepdf', 'mephoto']);
    expect(tab('available').textContent).toContain('(5)');
    expect(cards().find(card => card.getAttribute('data-product-id') === 'meide')?.querySelector('[data-open-web-url]')?.getAttribute('data-open-web-url')).toBe('https://meapps.vercel.app/meide/');
    const mePdfDesktopCard = cards().find(card => card.getAttribute('data-product-id') === 'mepdf');
    expect(mePdfDesktopCard?.querySelector('[data-open-product-detail="mepdf"]')).not.toBeNull();
    expect(mePdfDesktopCard?.querySelector('[data-open-web-url]')).not.toBeNull();
    expect(mePdfDesktopCard?.querySelector('.shared-pwa-chip')).toBeNull();
    (desktopPortal as any).meDocMessage = 'Opened meDocs.';
    (desktopDom.doc.querySelector('[data-open-product-detail="meide"]') as HTMLElement).click();
    expect(desktopDom.doc.getElementById('detail-product-title')?.textContent).toBe('meIDE AI');
    expect(desktopDom.doc.querySelector('.shared-detail-page .ws-managed-message')).toBeNull();
    (desktopDom.doc.querySelector('[data-close-product-detail]') as HTMLButtonElement).click();
    tab('upcoming').click();
    expect(cardIds()).not.toContain('medocs');
    expect(cardIds()).not.toContain('meide');
    expect(tab('upcoming').textContent).toContain(`(${cards().length})`);
    tab('all').click();
    const wsSearch = desktopDom.doc.getElementById('ws-studios-search-input') as HTMLInputElement;
    expect(wsSearch).not.toBeNull();
    wsSearch.value = 'medocs';
    wsSearch.dispatchEvent({ type: 'input' } as unknown as Event);
    const wsDetailBtn = desktopDom.doc.getElementById('ws-shared-catalog-grid')!.querySelector('[data-open-product-detail="medocs"]') as HTMLButtonElement;
    expect(wsDetailBtn).not.toBeNull();
    wsDetailBtn.click();
    expect(desktopDom.doc.getElementById('detail-product-title')?.textContent).toBe('meDocs');
    (desktopDom.doc.querySelector('[data-close-product-detail]') as HTMLButtonElement).click();

    // Clear search and verify Desktop App & Game Library tab shows iOS games with iOS/QR action
    const wsSearchReset = desktopDom.doc.getElementById('ws-studios-search-input') as HTMLInputElement;
    wsSearchReset.value = '';
    wsSearchReset.dispatchEvent({ type: 'input' } as unknown as Event);
    tab('library').click();
    expect(cardIds()).toEqual(expect.arrayContaining(['ipogo', 'terraria', 'gta-v']));
    const iosSheetBtn = desktopDom.doc.getElementById('ws-shared-catalog-grid')!.querySelector('[data-open-ios-sheet="ipogo"]') as HTMLButtonElement;
    expect(iosSheetBtn).not.toBeNull();
    iosSheetBtn.click();
    expect(desktopDom.doc.getElementById('ios-install-sheet-overlay')).not.toBeNull();
  });

  it('supports Phase 2 Dual-Mode filtering, macOS/Linux detection, iOS Install Sheet & Mobile Nav', () => {
    expect(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)')).toBe('macos');
    expect(detectClientPlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');

    const iosProduct: CatalogProduct = {
      id: 'retro-arcade',
      section: 'library',
      name: 'Retro Arcade',
      category: 'game',
      categoryLabel: { en: 'Game', th: 'เกม' },
      tagline: { en: 'Arcade', th: 'เกมอาเขต' },
      description: { en: 'iOS game', th: 'เกม iOS' },
      status: 'active',
      version: '1.2.0',
      publisher: 'Community',
      bundleId: 'com.example.retro',
      icon: 'mobile',
      accentColor: '#c5a45e',
      glowColor: 'rgba(197,164,94,0.3)',
      keywords: ['retro'],
      channels: [
        {
          platform: 'ios',
          type: 'ios-ota',
          stability: 'stable',
          version: '1.2.0',
          arch: 'arm64',
          url: 'https://cdn.example.com/retro.ipa',
          sizeBytes: 50_000_000,
          sha256: 'b'.repeat(64),
          signed: true,
          bundleId: 'com.example.retro',
        },
      ],
    };

    const studioProduct: CatalogProduct = {
      ...iosProduct,
      id: 'medocs',
      section: 'studio',
      name: 'meDocs',
      category: 'document',
    };

    expect(filterCatalogProducts([studioProduct, iosProduct], { section: 'library' }).map(p => p.id)).toEqual(['retro-arcade']);
    expect(filterCatalogProducts([studioProduct, iosProduct], { section: 'studio' }).map(p => p.id)).toEqual(['medocs']);

    const signedLinks = getIosInstallLinks(iosProduct, iosProduct.channels[0]);
    expect(signedLinks.otaUrl).toContain('itms-services://?action=download-manifest&url=');
    expect(signedLinks.altStoreSourceUrl).toContain('altstore://source?url=');
    expect(signedLinks.sideStoreSourceUrl).toContain('sidestore://source?url=');

    const unsignedLinks = getIosInstallLinks(iosProduct, { ...iosProduct.channels[0], type: 'ios-ipa', signed: false });
    expect(unsignedLinks.otaUrl).toBeNull();

    const controlsHtml = renderSharedFilterControls({
      lang: 'th',
      isDesktop: false,
      query: '',
      section: 'library',
      studioCount: 20,
      libraryCount: 1,
      detectedPlatform: 'macos',
      showPwaInstallBanner: true,
      category: 'all',
      platform: 'all',
      status: 'all',
    });
    expect(controlsHtml).toContain('data-lib-section="studio"');
    expect(controlsHtml).toContain('data-lib-section="library"');
    expect(controlsHtml).toContain('data-lib-platform="macos"');
    expect(controlsHtml).toContain('data-lib-platform="linux"');
    expect(controlsHtml).toContain('data-pwa-install-banner="true"');

    const sheetHtml = renderIosInstallSheetModal(iosProduct, 'th');
    expect(sheetHtml).toContain('itms-services://');
    expect(sheetHtml).toContain('altstore://source?url=');
    expect(sheetHtml).toContain('sidestore://source?url=');
    expect(sheetHtml).toContain('Sideloadly');
    expect(sheetHtml).toContain('data-qr-ios-sheet="true"');
    expect(sheetHtml).toContain('<svg xmlns="http://www.w3.org/2000/svg"');

    const detailHtml = renderProductDetailView(iosProduct, { lang: 'th', isDesktop: false });
    expect(detailHtml).toContain('data-qr-handoff="true"');
    expect(detailHtml).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(detailHtml).toContain('https://meapps.vercel.app/apps/retro-arcade/');

    // Oversized product ID degrades gracefully without crashing detail view or iOS sheet
    const oversizedProduct: CatalogProduct = { ...iosProduct, id: 'x'.repeat(220) };
    expect(() => renderProductDetailView(oversizedProduct, { lang: 'en', isDesktop: false })).not.toThrow();
    expect(renderProductDetailView(oversizedProduct, { lang: 'en', isDesktop: false })).not.toContain('data-qr-handoff="true"');
    expect(() => renderIosInstallSheetModal(oversizedProduct, 'en')).not.toThrow();
    expect(renderIosInstallSheetModal(oversizedProduct, 'en')).not.toContain('data-qr-ios-sheet="true"');

    const navHtml = renderMobileBottomNav({
      lang: 'th',
      activeSection: 'library',
      activePlatform: 'all',
      hasDetailOpen: false,
    });
    expect(navHtml).toContain('mobile-bottom-nav');
    expect(navHtml).toContain('data-mobile-ios-filter="true"');
  });
});
