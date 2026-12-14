import { formatBytes } from '@mecraft/core-bridge';
import {
  detectClientPlatform,
  getIosInstallLinks,
  getRecommendedChannel,
  type CatalogCategory,
  type CatalogChannel,
  type CatalogPlatform,
  type CatalogProduct,
  type CatalogSection,
  type CatalogStatus,
} from './catalog';
import { renderQrSvg, type QrSvgOptions } from './qr-svg';

function safeRenderQrSvg(text: string, opts: QrSvgOptions): string {
  try {
    return renderQrSvg(text, opts);
  } catch {
    return '';
  }
}

export interface LibraryViewOptions {
  lang: 'en' | 'th';
  isDesktop: boolean;
  query: string;
  section?: CatalogSection | 'all';
  studioCount?: number;
  libraryCount?: number;
  detectedPlatform?: CatalogPlatform;
  showPwaInstallBanner?: boolean;
  category: CatalogCategory | 'all';
  platform: CatalogPlatform | 'all';
  status: CatalogStatus | 'all';
  installedOnly?: boolean;
  installedMap?: Record<string, { installed: boolean; version?: string | null; exePath?: string | null }>;
  catalogFromCache?: boolean;
  catalogError?: string | null;
}

const DIRECT_CHANNEL_TYPES = new Set<string>([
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

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function statusLabel(status: CatalogStatus, lang: 'en' | 'th'): string {
  if (status === 'active') return lang === 'th' ? 'ใช้งานได้จริง' : 'Ready';
  if (status === 'preview') return lang === 'th' ? 'รุ่นทดลอง' : 'Preview';
  return lang === 'th' ? 'กำลังพัฒนา' : 'In Development';
}

export function platformLabel(platform: CatalogPlatform, lang: 'en' | 'th'): string {
  switch (platform) {
    case 'web':
      return lang === 'th' ? 'เว็บแอป' : 'Web App';
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    case 'ios':
      return 'iOS';
    case 'android':
      return 'Android';
  }
}

export function channelTypeLabel(ch: CatalogChannel, lang: 'en' | 'th'): string {
  switch (ch.type) {
    case 'web-app':
      return lang === 'th' ? 'เว็บแอป (PWA)' : 'Web App (PWA)';
    case 'windows-msi':
    case 'windows-exe':
      return 'Windows (.exe)';
    case 'macos-dmg':
      return 'macOS (.dmg)';
    case 'macos-pkg':
      return 'macOS (.pkg)';
    case 'linux-appimage':
      return 'Linux (.AppImage)';
    case 'linux-deb':
      return 'Linux (.deb)';
    case 'app-store':
      return 'App Store';
    case 'testflight':
      return 'TestFlight';
    case 'ios-ipa':
      return 'iOS (.ipa)';
    case 'ios-ota':
      return 'iOS OTA';
    case 'google-play':
      return 'Google Play';
    case 'android-apk':
      return 'Android APK';
    case 'archive-zip':
      return 'Archive (.zip)';
  }
}

export function renderSharedFilterControls(opts: LibraryViewOptions): string {
  const th = opts.lang === 'th';
  const activeSection = opts.section ?? 'all';
  const studioCount = opts.studioCount ?? 0;
  const libraryCount = opts.libraryCount ?? 0;
  const totalCount = studioCount + libraryCount;

  const categories: Array<{ key: CatalogCategory | 'all'; label: string }> = [
    { key: 'all', label: th ? 'ทุกหมวด' : 'All Categories' },
    { key: 'document', label: th ? 'เอกสาร' : 'Document' },
    { key: 'photo', label: th ? 'ภาพและสี' : 'Photo & Color' },
    { key: 'utility', label: th ? 'เครื่องมือ' : 'Utility' },
    { key: 'vector', label: th ? 'เวกเตอร์และ CAD' : 'Vector & CAD' },
    { key: 'video', label: th ? 'วิดีโอและโมชัน' : 'Video & Motion' },
    { key: 'audio', label: th ? '3D และเสียง' : '3D & Audio' },
    { key: 'game', label: th ? 'เกม' : 'Games' },
    { key: 'mobile-app', label: th ? 'แอปมือถือ' : 'Mobile Apps' },
    { key: 'tools', label: th ? 'เครื่องมือเสริม' : 'Tools' },
    { key: 'developer', label: th ? 'นักพัฒนา' : 'Developer' },
  ];

  const platforms: Array<{ key: CatalogPlatform | 'all'; label: string }> = [
    { key: 'all', label: th ? 'ทุกแพลตฟอร์ม' : 'All Platforms' },
    { key: 'web', label: th ? 'เว็บ' : 'Web' },
    { key: 'windows', label: 'Windows' },
    { key: 'macos', label: 'macOS' },
    { key: 'linux', label: 'Linux' },
    { key: 'ios', label: 'iOS' },
    { key: 'android', label: 'Android' },
  ];

  const statuses: Array<{ key: CatalogStatus | 'all'; label: string }> = [
    { key: 'all', label: th ? 'ทุกสถานะ' : 'All Statuses' },
    { key: 'active', label: statusLabel('active', opts.lang) },
    { key: 'preview', label: statusLabel('preview', opts.lang) },
    { key: 'in-dev', label: statusLabel('in-dev', opts.lang) },
  ];

  const detected = !opts.isDesktop ? opts.detectedPlatform : undefined;

  return `
    <div class="shared-library-controls" data-shared-controls="true">
      <div class="dual-mode-tabs" role="tablist" aria-label="${th ? 'เลือกโซนคลังซอฟต์แวร์' : 'Select catalog zone'}">
        <button
          type="button"
          role="tab"
          class="dual-mode-tab ${activeSection === 'all' ? 'active' : ''}"
          data-lib-section="all"
          aria-selected="${activeSection === 'all'}"
        >
          <span>${th ? 'ทั้งหมด' : 'All'}</span>
          ${totalCount > 0 ? `<span class="dual-mode-count">${totalCount}</span>` : ''}
        </button>
        <button
          type="button"
          role="tab"
          class="dual-mode-tab ${activeSection === 'studio' ? 'active' : ''}"
          data-lib-section="studio"
          aria-selected="${activeSection === 'studio'}"
        >
          <span>⚡ meApps Studios</span>
          ${studioCount > 0 ? `<span class="dual-mode-count">${studioCount}</span>` : ''}
        </button>
        <button
          type="button"
          role="tab"
          class="dual-mode-tab ${activeSection === 'library' ? 'active' : ''}"
          data-lib-section="library"
          aria-selected="${activeSection === 'library'}"
        >
          <span>📦 ${th ? 'App & Game Library' : 'App & Game Library'}</span>
          <span class="dual-mode-count">${libraryCount}</span>
        </button>
      </div>

      ${(!opts.isDesktop && opts.showPwaInstallBanner) ? `
        <div class="pwa-install-strip" data-pwa-install-banner="true" role="region" aria-label="${th ? 'ติดตั้งเว็บแอป' : 'Install Web App'}">
          <div class="pwa-install-copy">
            <strong>📲 ${th ? 'ติดตั้ง meApps ลงบนหน้าจอโฮม' : 'Install meApps on Your Home Screen'}</strong>
            <span>${th ? 'เปิดใช้งานแบบเต็มจอและเข้าถึงคลังดาวน์โหลดได้รวดเร็ว' : 'Full-screen Web App experience with instant catalog access.'}</span>
          </div>
          <div class="pwa-install-actions">
            <button type="button" class="shared-btn-primary" data-trigger-pwa-install="true">${th ? 'ติดตั้งเว็บแอป' : 'Install Web App'}</button>
            <button type="button" class="shared-btn-secondary" data-dismiss-pwa-banner="true" aria-label="${th ? 'ซ่อน' : 'Dismiss'}">✕</button>
          </div>
        </div>
      ` : ''}

      ${detected && detected !== 'web' ? `
        <div class="os-detect-bar" role="status">
          <span>🧭 ${th ? 'ตรวจพบอุปกรณ์:' : 'Detected device:'} <strong>${esc(platformLabel(detected, opts.lang))}</strong></span>
          <button
            type="button"
            class="shared-pill ${opts.platform === detected ? 'active' : ''}"
            data-lib-platform="${detected}"
            aria-pressed="${opts.platform === detected}"
          >${th ? `กรองเฉพาะ ${platformLabel(detected, opts.lang)}` : `Filter for ${platformLabel(detected, opts.lang)}`}</button>
        </div>
      ` : ''}

      <div class="shared-filter-row">
        <div class="shared-filter-group" role="group" aria-label="${th ? 'กรองตามหมวดหมู่' : 'Filter by category'}">
          ${categories.map(c => `
            <button
              type="button"
              class="shared-pill ${opts.category === c.key ? 'active' : ''}"
              data-lib-cat="${c.key}"
              aria-pressed="${opts.category === c.key}"
            >${esc(c.label)}</button>
          `).join('')}
        </div>
      </div>
      <div class="shared-filter-row shared-filter-row-secondary">
        <div class="shared-filter-group" role="group" aria-label="${th ? 'กรองตามแพลตฟอร์ม' : 'Filter by platform'}">
          ${platforms.map(p => `
            <button
              type="button"
              class="shared-pill ${opts.platform === p.key ? 'active' : ''}"
              data-lib-platform="${p.key}"
              aria-pressed="${opts.platform === p.key}"
            >${esc(p.label)}</button>
          `).join('')}
        </div>
        <div class="shared-filter-group" role="group" aria-label="${th ? 'กรองตามสถานะ' : 'Filter by status'}">
          ${statuses.map(s => `
            <button
              type="button"
              class="shared-pill ${opts.status === s.key ? 'active' : ''}"
              data-lib-status="${s.key}"
              aria-pressed="${opts.status === s.key}"
            >${esc(s.label)}</button>
          `).join('')}
          ${opts.isDesktop ? `
            <button
              type="button"
              class="shared-pill shared-pill-installed ${opts.installedOnly ? 'active' : ''}"
              data-lib-installed-only="true"
              aria-pressed="${Boolean(opts.installedOnly)}"
            >✓ ${th ? 'ติดตั้งแล้ว' : 'Installed'}</button>
          ` : ''}
        </div>
      </div>
      ${opts.catalogFromCache ? `
        <div class="shared-catalog-notice" role="status">
          <span>${th ? 'กำลังแสดงข้อมูลจากแคชล่าสุด (ออฟไลน์)' : 'Showing last verified offline catalog cache.'}</span>
          <button type="button" class="shared-retry-link" data-lib-retry="true">${th ? 'ลองโหลดใหม่' : 'Retry'}</button>
        </div>
      ` : ''}
      ${opts.catalogError && !opts.catalogFromCache ? `
        <div class="shared-catalog-notice is-warning" role="status">
          <span>${th ? 'ไม่สามารถโหลดแค็ตตาล็อกออนไลน์ได้ — แอปที่ติดตั้งไว้ยังเปิดใช้งานได้' : 'Could not reach online catalog — installed apps remain available offline.'}</span>
          <button type="button" class="shared-retry-link" data-lib-retry="true">${th ? 'ลองใหม่' : 'Retry'}</button>
        </div>
      ` : ''}
    </div>
  `;
}

export function renderCatalogProductCard(
  product: CatalogProduct,
  opts: {
    lang: 'en' | 'th';
    isDesktop: boolean;
    localStatus?: { installed: boolean; version?: string | null; exePath?: string | null };
  },
): string {
  const th = opts.lang === 'th';
  const platforms = Array.from(new Set(product.channels.map(c => c.platform)));
  const winChannel = product.channels.find(c => c.platform === 'windows');
  const installed = opts.localStatus?.installed === true;
  const isCoreApp = product.id === 'medocs' || product.id === 'medoc' || product.id === 'meide' || product.id === 'mecraft';
  const isReady = product.status === 'active';
  const meIdeWeb = product.id === 'meide' && isReady
    ? product.channels.find(channel => channel.type === 'web-app' && channel.stability === 'stable')
    : undefined;
  const webAppChannel = isReady
    ? (product.channels.find(channel => channel.type === 'web-app' && channel.stability === 'stable')
      ?? product.channels.find(channel => channel.type === 'web-app'))
    : undefined;
  const shouldBlur = !isReady;
  const imgSrc = product.image || '/branding/mecraft-suite-wide.webp';

  return `
    <article class="shared-product-card status-${product.status} ${shouldBlur ? 'is-blurred-card' : ''} ${!opts.isDesktop ? 'is-web-clickable-card' : ''}" data-product-id="${esc(product.id)}" data-open-product-detail="${esc(product.id)}" ${!opts.isDesktop ? 'tabindex="0"' : ''} style="--app-accent: ${esc(product.accentColor)}">
      <div class="shared-card-media">
        <img src="${esc(imgSrc)}" alt="${esc(product.name)}" loading="lazy" onerror="this.style.display='none'" class="${shouldBlur ? 'is-blurred' : ''}" />
        ${shouldBlur ? `
          <div class="shared-blur-lock-overlay" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>${th ? (product.status === 'in-dev' ? 'กำลังพัฒนา' : 'เร็วๆ นี้') : (product.status === 'in-dev' ? 'In Development' : 'Coming Soon')}</span>
          </div>
        ` : ''}
        <span class="shared-status-badge is-${product.status}">${esc(statusLabel(product.status, opts.lang))}</span>
      </div>
      <div class="shared-card-body">
        <div class="shared-card-meta">
          <span class="shared-cat-label">${esc(product.categoryLabel[opts.lang])}${product.section === 'library' && product.publisher ? ` · ${esc(product.publisher)}` : ''}</span>
          <span class="shared-version-label">v${esc(product.version)}</span>
        </div>
        ${opts.isDesktop ? `
          <h3 class="shared-card-title">${esc(product.name)}</h3>
        ` : `
          <h3 class="shared-card-title">
            <a href="/apps/${esc(product.id)}/" class="shared-card-title-link" data-product-link="${esc(product.id)}">${esc(product.name)}</a>
          </h3>
        `}
        <p class="shared-card-tagline">${esc(product.tagline[opts.lang])}</p>
        <div class="shared-platform-chips" aria-label="${th ? 'แพลตฟอร์มที่รองรับ' : 'Supported platforms'}">
          ${platforms.length > 0
            ? platforms.map(p => `<span class="shared-platform-chip">${esc(platformLabel(p, opts.lang))}</span>`).join('')
            : `<span class="shared-platform-chip is-muted">${th ? 'ยังไม่มีช่องทางเผยแพร่' : 'No release channels yet'}</span>`}
          ${!opts.isDesktop && product.channels.some(c => c.type === 'web-app') ? `<span class="shared-pwa-chip">${th ? 'เพิ่มไปยังหน้าจอโฮม' : 'Add to Home Screen'}</span>` : ''}
        </div>
        ${opts.isDesktop && opts.localStatus ? `
          <div class="shared-local-status ${installed ? 'is-installed' : ''}">
            ${installed
              ? `${th ? 'ติดตั้งแล้ว' : 'Installed'}${opts.localStatus.version ? ` · v${esc(opts.localStatus.version)}` : ''}`
              : (th ? 'ยังไม่ได้ติดตั้งบนเครื่อง' : 'Not installed')}
          </div>
        ` : ''}
      </div>
      ${opts.isDesktop ? `
        <div class="shared-card-actions ${!(isCoreApp || isReady) && product.section !== 'library' ? 'is-showcase-only' : ''}">
          ${product.section === 'library' ? `
            <button type="button" class="shared-btn-secondary" data-open-product-detail="${esc(product.id)}">
              ${th ? 'รายละเอียด' : 'Details'}
            </button>
            ${product.channels.some(c => c.type === 'ios-ipa' || c.type === 'ios-ota') ? `
              <button type="button" class="shared-btn-primary" data-open-ios-sheet="${esc(product.id)}">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
                <span>${th ? 'iOS / QR' : 'iOS / QR'}</span>
              </button>
            ` : product.channels[0]?.url ? `
              <a href="${esc(product.channels[0].url)}" class="shared-btn-primary" target="_blank" rel="noopener noreferrer">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                <span>${th ? 'ดาวน์โหลด' : 'Download'}</span>
              </a>
            ` : ''}
          ` : !(isCoreApp || isReady) ? `
            <span class="shared-showcase-pill">
              ${shouldBlur
                ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>${th ? 'กำลังพัฒนา' : 'In Development'}</span>`
                : `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg><span>${th ? 'ภาพตัวอย่างโปรแกรม' : 'Studio Preview'}</span>`}
            </span>
          ` : `
            <button type="button" class="shared-btn-secondary" data-open-product-detail="${esc(product.id)}">
              ${th ? 'รายละเอียด' : 'Details'}
            </button>
            ${installed && (product.id === 'medocs' || product.id === 'medoc') ? `
              <button type="button" class="shared-btn-primary" data-medoc-action="open">
                ${th ? 'เปิด meDocs' : 'Open meDocs'}
              </button>
            ` : (product.id === 'medocs' || product.id === 'medoc') && winChannel ? `
              <button type="button" class="shared-btn-primary" data-medoc-action="install">
                ${th ? 'ติดตั้ง' : 'Install'}
              </button>
            ` : meIdeWeb ? `
              <button type="button" class="shared-btn-primary" data-open-web-url="${esc(meIdeWeb.url)}">
                ${th ? 'เปิด meIDE บนเว็บ' : 'Open meIDE on Web'}
              </button>
            ` : webAppChannel ? `
              <button type="button" class="shared-btn-primary" data-open-web-url="${esc(webAppChannel.url)}">
                ${th ? 'เปิดเว็บแอป' : 'Open Web App'}
              </button>
            ` : ''}
          `}
        </div>
      ` : ''}
    </article>
  `;
}

export function renderProductDetailView(
  product: CatalogProduct,
  opts: {
    lang: 'en' | 'th';
    isDesktop: boolean;
    localStatus?: { installed: boolean; version?: string | null; exePath?: string | null };
    meDocAction?: 'install' | 'open' | 'update' | 'retry';
    meDocBusy?: boolean;
    meDocMessage?: string;
    meDocError?: boolean;
    meDocProgress?: number | null;
    shareCopied?: boolean;
    showcaseMeta?: {
      emblemHtml?: string;
      industryCounterpart?: string;
      enginePill?: string;
      shortcuts?: Array<{ key: string; action: string }>;
    };
  },
): string {
  const th = opts.lang === 'th';
  const clientPlatform = opts.isDesktop ? 'windows' : detectClientPlatform();
  const windowsChannels = product.channels.filter(channel => channel.platform === 'windows');
  const preferredWindows = windowsChannels.find(channel => Boolean(channel.launcherManaged) === opts.isDesktop);
  const channels = windowsChannels.some(channel => channel.launcherManaged) && preferredWindows
    ? product.channels.filter(channel => channel.platform !== 'windows' || channel === preferredWindows)
    : product.channels;
  const recommended = getRecommendedChannel({ ...product, channels }, clientPlatform);
  const otherChannels = channels.filter(channel => channel !== recommended);
  const imgSrc =
    product.id === 'medocs'
      ? '/branding/preview-medocs.webp'
      : product.id === 'meide'
        ? '/branding/preview-meide.webp'
        : (product.image || '/branding/mecraft-suite-wide.webp');
  const specs = product.specs?.[opts.lang] ?? [];
  const formats = product.supportedFormats ?? [];
  const shortcuts = opts.showcaseMeta?.shortcuts ?? [];
  const mobileHandoffUrl = product.id === 'mecraft'
    ? 'https://meapps.vercel.app/'
    : `https://meapps.vercel.app/apps/${product.id}/`;
  const hasIosChannel = product.channels.some(ch => ch.platform === 'ios');
  const detailQrSvg = product.status !== 'in-dev'
    ? safeRenderQrSvg(mobileHandoffUrl, {
      size: 136,
      ariaLabel: th ? `QR Code เปิด ${product.name} บนมือถือ` : `QR Code to open ${product.name} on mobile`,
    })
    : '';

  const renderChannelCard = (ch: CatalogChannel, isRecommended: boolean) => {
    const isDirect = DIRECT_CHANNEL_TYPES.has(ch.type);
    const isIosPackage = ch.type === 'ios-ipa' || ch.type === 'ios-ota';
    const isWeb = ch.type === 'web-app';
    const downloadHref = product.id === 'mecraft' ? '/downloads/' : ch.url;
    const iosLinks = isIosPackage ? getIosInstallLinks(product, ch) : null;

    return `
      <div class="detail-channel-card ${isRecommended ? 'is-recommended' : ''}">
        <div class="detail-channel-info">
          <div class="detail-channel-badges">
            ${isRecommended ? `<span class="channel-badge-rec">${th ? 'แนะนำสำหรับอุปกรณ์นี้' : 'Recommended for this device'}</span>` : ''}
            <span class="channel-badge-platform">${esc(platformLabel(ch.platform, opts.lang))}</span>
            <span class="channel-badge-type">${esc(channelTypeLabel(ch, opts.lang))}</span>
            ${ch.stability === 'preview' ? `<span class="channel-badge-preview">${th ? 'รุ่นทดลอง' : 'Preview'}</span>` : ''}
            ${isIosPackage ? `<span class="channel-badge-ios-sign ${iosLinks?.otaUrl ? 'is-signed' : ''}">${iosLinks?.otaUrl ? (th ? 'Signed · OTA พร้อมลง' : 'Signed · OTA Ready') : (th ? 'Unsigned · Sideload' : 'Unsigned · Sideload')}</span>` : ''}
            ${isWeb ? `<span class="shared-pwa-chip">${th ? 'เพิ่มไปยังหน้าจอโฮม' : 'Add to Home Screen'}</span>` : ''}
          </div>
          <div class="detail-channel-meta">
            <span>${th ? 'รุ่น' : 'Version'} ${esc(ch.version)}</span>
            ${ch.arch ? `<span>· ${esc(ch.arch)}</span>` : ''}
            ${ch.sizeBytes ? `<span>· ${esc(formatBytes(ch.sizeBytes))}</span>` : ''}
            ${product.minOsVersion ? `<span>· Min OS ${esc(product.minOsVersion)}</span>` : ''}
          </div>
          ${isDirect && ch.sha256 ? `
            <div class="detail-channel-hash">
              <span>SHA-256:</span>
              <code>${esc(ch.sha256)}</code>
            </div>
          ` : ''}
          ${ch.mirrorUrls && ch.mirrorUrls.length > 0 ? `
            <div class="detail-channel-mirrors">
              <span>${th ? 'ลิงก์สำรอง:' : 'Mirrors:'}</span>
              ${ch.mirrorUrls.map((m, idx) => `<a href="${esc(m)}" target="_blank" rel="noopener noreferrer">${th ? `สำรอง ${idx + 1}` : `Mirror ${idx + 1}`}</a>`).join(' · ')}
            </div>
          ` : ''}
        </div>
        <div class="detail-channel-actions">
          ${isWeb ? `
            ${opts.isDesktop ? `
              ${product.status === 'active' ? `
                <button type="button" class="shared-btn-primary" data-open-web-url="${esc(ch.url)}">
                  ${th ? 'เปิดบนเว็บ' : 'Open on Web'}
                </button>
              ` : ''}
            ` : `
              ${product.id !== 'mecraft' && product.status === 'active' ? `
                <a href="${esc(ch.url)}" class="shared-btn-primary">🚀 ${th ? `เปิด ${esc(product.name)} บนเว็บ` : `Open ${esc(product.name)} on Web`}</a>
              ` : ''}
              <button type="button" class="shared-btn-secondary" data-open-homescreen-guide="true">${th ? 'เพิ่มไปยังหน้าจอโฮม' : 'Add to Home Screen'}</button>
            `}
          ` : isIosPackage && iosLinks ? `
            ${iosLinks.otaUrl ? `
              <a href="${esc(iosLinks.otaUrl)}" class="shared-btn-primary">📲 ${th ? 'ติดตั้งตรงบน iOS (OTA)' : 'Direct iOS Install (OTA)'}</a>
              <button type="button" class="shared-btn-secondary" data-open-ios-sheet="${esc(product.id)}">${th ? 'วิธีติดตั้ง / Sideload' : 'Install & Sideload Guide'}</button>
            ` : `
              <button type="button" class="shared-btn-primary" data-open-ios-sheet="${esc(product.id)}">📲 ${th ? 'ติดตั้ง .ipa บน iOS' : 'Install .ipa on iOS'}</button>
              <a href="${esc(iosLinks.directIpaUrl)}" class="shared-btn-secondary" target="_blank" rel="noopener noreferrer">⬇ ${th ? 'ดาวน์โหลด .ipa' : 'Download .ipa'}</a>
            `}
          ` : opts.isDesktop && (product.id === 'medocs' || product.id === 'medoc') && ch.launcherManaged ? `
            <button type="button" class="shared-btn-primary" data-medoc-action="${opts.meDocAction ?? 'install'}" ${opts.meDocBusy ? 'disabled' : ''}>
              ${opts.meDocAction === 'open'
                ? (th ? 'เปิด meDocs' : 'Open meDocs')
                : opts.meDocAction === 'update'
                  ? (th ? 'อัปเดต meDocs' : 'Update meDocs')
                  : opts.meDocAction === 'retry'
                    ? (th ? 'ลองใหม่' : 'Retry')
                    : (th ? 'ติดตั้ง meDocs' : 'Install meDocs')}
            </button>
            ${opts.localStatus?.installed && opts.meDocAction === 'update' ? `
              <button type="button" class="shared-btn-secondary" data-medoc-action="open" ${opts.meDocBusy ? 'disabled' : ''}>
                ${th ? 'เปิด meDocs' : 'Open meDocs'}
              </button>
            ` : ''}
            ${opts.localStatus?.installed ? `
              <button type="button" class="shared-btn-secondary" data-medoc-action="uninstall" ${opts.meDocBusy ? 'disabled' : ''}>
                ${th ? 'ถอนการติดตั้ง' : 'Uninstall'}
              </button>
            ` : ''}
          ` : `
            <a href="${esc(downloadHref)}" class="shared-btn-primary" ${downloadHref.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''}>
              ${isDirect ? (product.id === 'mecraft' ? (th ? 'ดาวน์โหลดตัวติดตั้ง Windows 64 บิต' : 'Download Windows 64-bit Installer') : (th ? 'ดาวน์โหลด' : 'Download')) : (th ? 'เปิดช่องทาง' : 'Open Channel')}
            </a>
          `}
        </div>
      </div>
    `;
  };

  return `
    <section class="shared-detail-page" aria-labelledby="detail-product-title" style="--detail-accent: ${esc(product.accentColor)}; --detail-glow: ${esc(product.glowColor)};">
      <div class="shared-detail-topbar">
        ${opts.isDesktop ? `
          <button type="button" class="shared-btn-secondary" data-close-product-detail="true">← ${th ? 'กลับคลังผลิตภัณฑ์' : 'Back to Library'}</button>
        ` : `
          <a href="/" class="shared-btn-secondary" data-back-to-library="true">← ${th ? 'กลับคลังผลิตภัณฑ์' : 'Back to Library'}</a>
          <button type="button" class="shared-btn-secondary" data-copy-share-url="${esc(product.id)}">
            ${opts.shareCopied ? (th ? '✓ คัดลอกลิงก์แล้ว' : '✓ Link copied') : (th ? '🔗 แชร์ลิงก์หน้านี้' : '🔗 Share Link')}
          </button>
        `}
      </div>

      <div class="shared-detail-hero">
        <div class="shared-detail-art">
          <img src="${esc(imgSrc)}" alt="${esc(product.name)}" onerror="this.style.display='none'" class="${product.status !== 'active' ? 'is-blurred' : ''}" />
          ${product.status !== 'active' ? `
            <div class="shared-blur-lock-overlay" aria-hidden="true">
              <span>🔒 ${th ? (product.status === 'in-dev' ? 'กำลังพัฒนา' : 'เร็วๆ นี้') : (product.status === 'in-dev' ? 'In Development' : 'Coming Soon')}</span>
            </div>
          ` : ''}
        </div>
        <div class="shared-detail-summary">
          <div class="shared-detail-hero-head">
            ${opts.showcaseMeta?.emblemHtml ? `<div class="shared-detail-emblem" aria-hidden="true">${opts.showcaseMeta.emblemHtml}</div>` : ''}
            <div class="shared-card-meta">
              <span class="shared-cat-label">${esc(product.categoryLabel[opts.lang])}</span>
              <span class="shared-status-badge is-${product.status}">${esc(statusLabel(product.status, opts.lang))}</span>
              <span class="shared-version-label">v${esc(product.version)}</span>
            </div>
          </div>
          <h1 id="detail-product-title" class="shared-detail-title">${esc(product.name)}</h1>
          ${(opts.showcaseMeta?.industryCounterpart || opts.showcaseMeta?.enginePill) ? `
            <div class="shared-detail-pills">
              ${opts.showcaseMeta?.industryCounterpart ? `<span class="shared-detail-pill">✦ ${esc(opts.showcaseMeta.industryCounterpart)}</span>` : ''}
              ${opts.showcaseMeta?.enginePill ? `<span class="shared-detail-pill is-engine">⚡ ${esc(opts.showcaseMeta.enginePill)}</span>` : ''}
            </div>
          ` : ''}
          <p class="shared-detail-tagline">${esc(product.tagline[opts.lang])}</p>
          <p class="shared-detail-desc">${esc(product.description[opts.lang])}</p>
          ${product.sideloadNotes?.[opts.lang] ? `<p class="shared-privacy-note">ℹ️ ${esc(product.sideloadNotes[opts.lang])}</p>` : ''}
          <p class="shared-privacy-note">🔒 ${th ? 'ประมวลผลในเครื่อง 100% · เปิดดูและใช้งานหลักได้โดยไม่ต้องล็อกอิน' : '100% local privacy · No sign-in required to browse or use core tools.'}</p>
          ${opts.isDesktop && opts.localStatus ? `
            <div class="shared-local-box">
              <strong>${th ? 'สถานะบนเครื่องนี้:' : 'Local Status:'}</strong>
              <span>${opts.localStatus.installed
                ? `${th ? 'ติดตั้งแล้ว' : 'Installed'}${opts.localStatus.version ? ` · v${esc(opts.localStatus.version)}` : ''}`
                : (th ? 'ยังไม่ได้ติดตั้ง' : 'Not installed')}</span>
              ${opts.localStatus.exePath ? `<code class="shared-local-path">${esc(opts.localStatus.exePath)}</code>` : ''}
            </div>
          ` : ''}
        </div>
      </div>

      ${opts.meDocProgress !== null && opts.meDocProgress !== undefined ? `
        <div class="ws-managed-feedback"><progress max="100" value="${opts.meDocProgress}"></progress></div>
      ` : ''}
      ${opts.meDocMessage ? `
        <div class="ws-managed-message ${opts.meDocError ? 'is-error' : ''}" role="status">${esc(opts.meDocMessage)}</div>
      ` : ''}

      <div class="shared-detail-section">
        <h2>${th ? 'ช่องทางใช้งานและดาวน์โหลด' : 'Available Channels'}</h2>
        ${product.status === 'in-dev' || product.channels.length === 0 ? `
          <div class="shared-indev-notice" role="status">
            <strong>🚧 ${th ? 'กำลังพัฒนา (In Development)' : 'In Development'}</strong>
            <p>${th ? 'ผลิตภัณฑ์นี้ยังอยู่ในระหว่างการพัฒนา จึงยังไม่มีปุ่มติดตั้งหรือไฟล์ดาวน์โหลดในขณะนี้' : 'This product is still in development. No installer or download is available yet.'}</p>
          </div>
        ` : `
          <div class="detail-channels-list">
            ${recommended ? renderChannelCard(recommended, true) : ''}
            ${otherChannels.map(ch => renderChannelCard(ch, false)).join('')}
          </div>
        `}
      </div>

      ${detailQrSvg ? `
        <div class="shared-detail-section">
          <div class="qr-handoff-card" data-qr-handoff="true">
            <div class="qr-handoff-code" aria-hidden="false">${detailQrSvg}</div>
            <div class="qr-handoff-copy">
              <span class="qr-handoff-badge">PC → Mobile</span>
              <h3>${th ? (hasIosChannel ? 'สแกนเพื่อเปิดติดตั้งบน iPhone / iPad' : 'สแกนเพื่อเปิดหน้านี้บนมือถือ') : (hasIosChannel ? 'Scan to Install on iPhone / iPad' : 'Scan to Open on Your Phone')}</h3>
              <p>${th ? 'ใช้กล้องมือถือสแกน QR Code นี้เพื่อเปิดหน้าดาวน์โหลดบน Safari หรือ Chrome ทันทีโดยไม่ต้องพิมพ์ลิงก์' : 'Point your phone camera at this QR code to open this page directly in Safari or Chrome.'}</p>
              <code class="qr-handoff-url">${esc(mobileHandoffUrl)}</code>
            </div>
          </div>
        </div>
      ` : ''}

      ${specs.length > 0 ? `
        <div class="shared-detail-section">
          <h2>${th ? 'ความสามารถหลัก' : 'Key Capabilities'}</h2>
          <ul class="shared-specs-list">
            ${specs.map(s => `<li>✦ ${esc(s)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      ${formats.length > 0 ? `
        <div class="shared-detail-section">
          <h2>${th ? 'รูปแบบไฟล์ที่รองรับ' : 'Supported Formats'}</h2>
          <div class="detail-formats-wrap">
            ${formats.map(f => `<span class="detail-format-pill">.${esc(f)}</span>`).join('')}
          </div>
        </div>
      ` : ''}

      ${shortcuts.length > 0 ? `
        <div class="shared-detail-section">
          <h2>${th ? 'ปุ่มลัดแป้นพิมพ์ระดับโปร (Keyboard Shortcuts)' : 'Keyboard Shortcuts'}</h2>
          <div class="shared-shortcuts-grid">
            ${shortcuts.map(sc => `
              <div class="detail-shortcut-row">
                <kbd class="detail-kbd">${esc(sc.key)}</kbd>
                <span class="detail-action">${esc(sc.action)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

export function renderHomeScreenGuideModal(isOpen: boolean, lang: 'en' | 'th'): string {
  if (!isOpen) return '';
  const th = lang === 'th';
  return `
    <div class="homescreen-modal-overlay" id="homescreen-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="homescreen-modal-title">
      <div class="homescreen-modal-backdrop" id="homescreen-modal-backdrop"></div>
      <div class="homescreen-modal-card">
        <div class="homescreen-modal-header">
          <h2 id="homescreen-modal-title">📲 ${th ? 'เพิ่ม meApps ไปยังหน้าจอโฮม' : 'Add meApps to Home Screen'}</h2>
          <button type="button" id="btn-close-homescreen-modal" aria-label="${th ? 'ปิด' : 'Close'}">✕</button>
        </div>
        <div class="homescreen-modal-body">
          <div class="homescreen-step-box">
            <h3>🍎 iPhone / iPad (Safari)</h3>
            <ol>
              <li>${th ? 'เปิดหน้านี้ใน Safari' : 'Open this page in Safari.'}</li>
              <li>${th ? 'แตะปุ่ม แชร์ (Share) ที่แถบด้านล่างหรือด้านบน' : 'Tap the Share button.'}</li>
              <li>${th ? 'เลือก "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen) แล้วกด เพิ่ม' : 'Select "Add to Home Screen" and tap Add.'}</li>
            </ol>
            <p class="homescreen-note">${th ? 'หมายเหตุ: เป็นการเพิ่มเว็บแอปบนหน้าจอโฮม ไม่ใช่การติดตั้งไฟล์ IPA' : 'Note: This adds the web app to your Home Screen; it does not install a native IPA.'}</p>
          </div>
          <div class="homescreen-step-box">
            <h3>🤖 Android (Chrome)</h3>
            <ol>
              <li>${th ? 'เปิดหน้านี้ใน Google Chrome' : 'Open this page in Google Chrome.'}</li>
              <li>${th ? 'แตะเมนู ⋮ มุมขวาบน' : 'Tap the ⋮ menu in the top-right corner.'}</li>
              <li>${th ? 'เลือก "เพิ่มลงในหน้าจอหลัก" (Add to home screen / Install app)' : 'Tap "Add to home screen" or "Install app".'}</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderIosInstallSheetModal(
  product: CatalogProduct | null,
  lang: 'en' | 'th',
  iosSourceCopied = false,
): string {
  if (!product) return '';
  const th = lang === 'th';
  const iosChannel =
    product.channels.find(c => c.platform === 'ios' && (c.type === 'ios-ota' || c.type === 'ios-ipa') && c.stability === 'stable') ||
    product.channels.find(c => c.platform === 'ios' && (c.type === 'ios-ota' || c.type === 'ios-ipa'));
  if (!iosChannel) return '';

  const links = getIosInstallLinks(product, iosChannel);
  const bundleId = iosChannel.bundleId || product.bundleId || `app.meapps.library.${product.id}`;
  const iosPageUrl = `https://meapps.vercel.app/apps/${product.id}/`;
  const iosQrSvg = safeRenderQrSvg(iosPageUrl, {
    size: 116,
    ariaLabel: th ? `QR Code เปิดหน้าติดตั้ง ${product.name} บน iPhone` : `QR Code to open ${product.name} install page on iPhone`,
  });

  return `
    <div class="homescreen-modal-overlay ios-sheet-overlay" id="ios-install-sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="ios-sheet-title">
      <div class="homescreen-modal-backdrop" id="ios-sheet-backdrop"></div>
      <div class="homescreen-modal-card ios-sheet-card">
        <div class="homescreen-modal-header">
          <h2 id="ios-sheet-title">📲 ${th ? `ติดตั้ง ${esc(product.name)} บน iOS` : `Install ${esc(product.name)} on iOS`}</h2>
          <button type="button" id="btn-close-ios-sheet" aria-label="${th ? 'ปิด' : 'Close'}">✕</button>
        </div>
        <div class="homescreen-modal-body">
          <div class="ios-sheet-meta">
            <span><strong>Bundle ID:</strong> <code>${esc(bundleId)}</code></span>
            <span><strong>${th ? 'รุ่น:' : 'Version:'}</strong> v${esc(iosChannel.version)}</span>
            ${iosChannel.sizeBytes ? `<span><strong>${th ? 'ขนาด:' : 'Size:'}</strong> ${esc(formatBytes(iosChannel.sizeBytes))}</span>` : ''}
          </div>

          ${iosQrSvg ? `
            <div class="qr-handoff-card is-compact" data-qr-ios-sheet="true">
              <div class="qr-handoff-code">${iosQrSvg}</div>
              <div class="qr-handoff-copy">
                <span class="qr-handoff-badge">PC → iPhone</span>
                <h3>${th ? 'กำลังเปิดบนคอมอยู่ใช่ไหม? สแกนด้วยกล้อง iPhone' : 'Viewing on PC? Scan with iPhone Camera'}</h3>
                <p>${th ? 'สแกนเพื่อเปิดหน้านี้บน Safari ใน iPhone แล้วกดติดตั้งผ่าน AltStore / SideStore หรือ OTA ได้ทันที' : 'Scan to open this page in iPhone Safari for 1-tap AltStore, SideStore, or OTA install.'}</p>
              </div>
            </div>
          ` : ''}

          ${links.otaUrl ? `
            <div class="homescreen-step-box ios-tier-box is-ota">
              <div class="ios-tier-head">
                <span class="ios-tier-badge">Tier 1 · Signed OTA</span>
                <h3>${th ? 'ติดตั้งตรงผ่าน Safari (ไม่ต้องใช้คอม)' : 'Direct Safari OTA Install (No PC Required)'}</h3>
              </div>
              <p>${th ? 'ไฟล์นี้ลงนามพร้อมติดตั้งแบบ OTA แล้ว กดปุ่มด้านล่างใน Safari แล้วกด "ติดตั้ง" จากนั้นไปที่ การตั้งค่า → ทั่วไป → VPN และการจัดการอุปกรณ์ เพื่อเชื่อถือโปรไฟล์' : 'This package is signed for OTA installation. Tap below in Safari, confirm Install, then trust the profile in Settings → General → VPN & Device Management.'}</p>
              <a href="${esc(links.otaUrl)}" class="shared-btn-primary">📲 ${th ? 'กดเพื่อติดตั้งบน iPhone / iPad ทันที' : 'Install Now on iPhone / iPad'}</a>
            </div>
          ` : ''}

          <div class="homescreen-step-box ios-tier-box">
            <div class="ios-tier-head">
              <span class="ios-tier-badge">${links.otaUrl ? 'Tier 2' : 'Tier 1'} · 1-Tap Sideload Repo</span>
              <h3>AltStore / SideStore / Feather</h3>
            </div>
            <p>${th ? 'เพิ่มคลัง meApps iOS Source เพียงครั้งเดียวเพื่อกดติดตั้งและอัปเดต .ipa บน iOS ได้ทันที:' : 'Add the meApps iOS Source once to install and update .ipa apps directly on iOS:'}</p>
            <div class="ios-tier-actions">
              <a href="${esc(links.altStoreSourceUrl)}" class="shared-btn-primary">➕ ${th ? 'เปิดใน AltStore' : 'Open in AltStore'}</a>
              <a href="${esc(links.sideStoreSourceUrl)}" class="shared-btn-secondary">➕ ${th ? 'เปิดใน SideStore' : 'Open in SideStore'}</a>
              <button type="button" class="shared-btn-secondary" data-copy-ios-source="true">
                ${iosSourceCopied ? (th ? '✓ คัดลอก URL แล้ว' : '✓ Source URL Copied') : (th ? '📋 คัดลอก Source URL' : '📋 Copy Source URL')}
              </button>
            </div>
            <div class="ios-source-copy-row"><code>${esc(links.sourceFeedUrl)}</code></div>
          </div>

          <div class="homescreen-step-box ios-tier-box">
            <div class="ios-tier-head">
              <span class="ios-tier-badge">${links.otaUrl ? 'Tier 3' : 'Tier 2'} · Direct IPA & Sideloadly</span>
              <h3>${th ? 'ดาวน์โหลดไฟล์ .ipa + วิธีลงผ่านคอม / TrollStore' : 'Direct .ipa Download + Sideloadly / TrollStore Guide'}</h3>
            </div>
            <ol>
              <li>${th ? 'ดาวน์โหลดไฟล์ .ipa ด้านล่างลงเครื่อง' : 'Download the .ipa package below.'}</li>
              <li>${th ? 'บน PC/Mac: เปิด Sideloadly → เสียบสาย iPhone → ลากไฟล์ .ipa ใส่และกด Start (ใส่ Apple ID ฟรี)' : 'On PC/Mac: Open Sideloadly → connect iPhone → drag the .ipa and click Start.'}</li>
              <li>${th ? 'บน iPhone (TrollStore / ESign / Feather): แชร์ไฟล์ .ipa เข้าแอปเพื่อติดตั้งทันที' : 'On iPhone (TrollStore / ESign / Feather): Share the .ipa directly into your installer.'}</li>
            </ol>
            <div class="ios-tier-actions">
              <a href="${esc(links.directIpaUrl)}" class="shared-btn-secondary" target="_blank" rel="noopener noreferrer">⬇ ${th ? 'ดาวน์โหลด .ipa ตรง' : 'Download .ipa'}</a>
            </div>
            ${iosChannel.sha256 ? `<div class="detail-channel-hash"><span>SHA-256:</span><code>${esc(iosChannel.sha256)}</code></div>` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderMobileBottomNav(opts: {
  lang: 'en' | 'th';
  activeSection: CatalogSection | 'all';
  activePlatform: CatalogPlatform | 'all';
  hasDetailOpen: boolean;
}): string {
  const th = opts.lang === 'th';
  return `
    <nav class="mobile-bottom-nav" aria-label="${th ? 'เมนูนำทางมือถือ' : 'Mobile navigation'}">
      <button type="button" class="mobile-nav-btn ${!opts.hasDetailOpen && opts.activeSection === 'studio' ? 'active' : ''}" data-lib-section="studio" data-mobile-nav="true">
        <span aria-hidden="true">⚡</span>
        <span>Studios</span>
      </button>
      <button type="button" class="mobile-nav-btn ${!opts.hasDetailOpen && opts.activeSection === 'library' ? 'active' : ''}" data-lib-section="library" data-mobile-nav="true">
        <span aria-hidden="true">📦</span>
        <span>${th ? 'คลังแอป' : 'Library'}</span>
      </button>
      <button type="button" class="mobile-nav-btn ${!opts.hasDetailOpen && opts.activePlatform === 'ios' ? 'active' : ''}" data-mobile-ios-filter="true">
        <span aria-hidden="true">🍎</span>
        <span>iOS IPA</span>
      </button>
      <button type="button" class="mobile-nav-btn" data-open-homescreen-guide="true">
        <span aria-hidden="true">📲</span>
        <span>${th ? 'ลงจอโฮม' : 'Add App'}</span>
      </button>
    </nav>
  `;
}
