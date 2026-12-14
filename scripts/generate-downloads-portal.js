import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registryPath = path.join(root, 'catalog', 'registry.json');
const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));

const mecraftProduct = registry.products.find(p => p.id === 'mecraft');
const winChannel = mecraftProduct?.channels?.find(c => c.platform === 'windows') || {};
const macChannel = mecraftProduct?.channels?.find(c => c.platform === 'macos') || null;
const linuxChannel = mecraftProduct?.channels?.find(c => c.platform === 'linux') || null;

const version = winChannel.version || '1.0.12';
const downloadUrl = winChannel.url || `https://github.com/methastrategy/meCraft/releases/download/1.0.12/meCraft_1.0.12_x64-setup.exe`;
const filename = path.basename(new URL(downloadUrl).pathname) || 'meCraft_1.0.12_x64-setup.exe';
const sizeBytes = winChannel.sizeBytes || 95359872;
const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(1) + ' MB';
const sha256 = winChannel.sha256 || '0f3b6ffdda050bf8ef498b89c964e59b8202623ca4f5112f8f21b269b38125a2';

function escHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const releasesUrl = 'https://github.com/methastrategy/meCraft/releases';
const macDownloadUrl = macChannel?.url || releasesUrl;
const macBadge = macChannel?.version ? `v${macChannel.version} · ${macChannel.arch || 'universal'}` : 'Apple Silicon / Universal';
const macCtaText = macChannel?.url ? 'ดาวน์โหลด macOS (.dmg)' : 'ดูรุ่น macOS บน GitHub Releases';

const linuxDownloadUrl = linuxChannel?.url || releasesUrl;
const linuxBadge = linuxChannel?.version ? `v${linuxChannel.version} · ${linuxChannel.arch || 'x64'}` : 'x64 (.AppImage / .deb)';
const linuxCtaText = linuxChannel?.url ? 'ดาวน์โหลด Linux (.AppImage)' : 'ดูรุ่น Linux บน GitHub Releases';

const iosSourceUrl = 'https://meapps.vercel.app/ios/source.json';
const altStoreUrl = `altstore://source?url=${encodeURIComponent(iosSourceUrl)}`;
const sideStoreUrl = `sidestore://source?url=${encodeURIComponent(iosSourceUrl)}`;

const html = String.raw`<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#10151f">
  <meta name="description" content="ดาวน์โหลดตัวติดตั้ง meApps สำหรับ Windows 10/11 64-bit ตัวติดตั้งไฟล์เดียว (.exe Setup)">
  <title>ดาวน์โหลดตัวติดตั้ง meApps สำหรับ Windows (.exe Setup)</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, "IBM Plex Sans Thai", "Segoe UI", sans-serif; background: #10151f; color: #f2f5fb; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; line-height: 1.7; letter-spacing: 0; }
    a { color: inherit; }
    a:focus-visible, button:focus-visible { outline: 3px solid #8ab4ff; outline-offset: 3px; }
    header { border-bottom: 1px solid #303847; }
    .wrap { width: min(100% - 40px, 1040px); margin-inline: auto; }
    .nav { display: flex; justify-content: space-between; align-items: center; min-height: 72px; gap: 20px; }
    .brand { font-size: 20px; font-weight: 750; text-decoration: none; }
    .brand b { color: #c5a45e; }
    .back { color: #b9c4d5; text-decoration: none; }
    main { padding: 64px 0 96px; }
    .eyebrow { color: #c5a45e; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; }
    h1 { margin: 12px 0 12px; font-size: clamp(32px, 5vw, 52px); line-height: 1.2; }
    .intro { max-width: 670px; color: #bac5d6; font-size: 18px; }
    .product { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 390px); overflow: hidden; margin-top: 38px; border: 1px solid #3b4656; border-radius: 18px; background: #1b2330; }
    .product-info { padding: clamp(28px, 5vw, 50px); }
    .product-art { min-height: 310px; background: #111b26 url("/branding/mecraft-suite-wide.webp") center / cover no-repeat; }
    h2 { margin: 0 0 10px; font-size: 28px; line-height: 1.3; }
    .product-info p { color: #c9d2df; }
    .filename { display: inline-block; padding: 5px 12px; border: 1px solid #566176; border-radius: 7px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 14px; color: #f1e1b9; }
    .status { min-height: 52px; margin: 22px 0 14px; color: #dce7f5; }
    .status[data-kind="error"] { color: #ffbdb8; }
    .download { display: inline-flex; min-height: 48px; align-items: center; justify-content: center; padding: 10px 22px; border-radius: 9px; background: #c9ad70; color: #14202c; font-weight: 750; text-decoration: none; }
    .download:hover { background: #e3c78a; }
    .download[hidden] { display: none; }
    .secondary { display: inline-flex; min-height: 44px; align-items: center; color: #b9d2ff; }
    .meta { margin-top: 13px; font-size: 14px; color: #aebbcf; overflow-wrap: anywhere; }
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 28px; }
    .step { padding: 22px; border: 1px solid #303b49; border-radius: 12px; background: #161d27; }
    .step strong { display: block; font-size: 16px; }
    .step p { margin: 7px 0 0; color: #abb9ca; font-size: 14px; }
    .platforms-section { margin-top: 56px; }
    .platforms-header { margin-bottom: 20px; }
    .platforms-header h2 { margin: 8px 0 6px; font-size: 26px; }
    .platforms-header p { margin: 0; color: #abb9ca; font-size: 15px; }
    .platforms-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
    .platform-card { display: flex; flex-direction: column; gap: 12px; padding: 24px; border: 1px solid #303b49; border-radius: 16px; background: #161d27; }
    .platform-card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .platform-card h3 { margin: 0; font-size: 19px; color: #f2f5fb; }
    .platform-badge { display: inline-block; padding: 3px 9px; border-radius: 999px; border: 1px solid #445166; background: #1e2736; color: #e2c788; font-size: 12px; font-weight: 600; }
    .platform-card p { margin: 0; color: #bac5d6; font-size: 14px; }
    .platform-note { padding: 10px 12px; border-radius: 9px; background: #0f1520; border: 1px solid #283244; color: #aebcd0; font-size: 13px; }
    .platform-note code { display: block; margin-top: 5px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; color: #f1e1b9; overflow-wrap: anywhere; }
    .platform-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 4px; }
    .btn-outline { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; padding: 8px 14px; border-radius: 8px; border: 1px solid #4a576d; background: #1e2736; color: #e6eefb; font-size: 13px; font-weight: 650; text-decoration: none; cursor: pointer; }
    .btn-outline:hover { border-color: #c9ad70; color: #f1e1b9; }
    .source-copy-box { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 9px; background: #0f1520; border: 1px solid #283244; }
    .source-copy-box code { flex: 1; min-width: 0; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; color: #f1e1b9; overflow-wrap: anywhere; }
    footer { padding: 24px 0 40px; color: #9facbf; border-top: 1px solid #303847; font-size: 14px; }
    footer .wrap { display: flex; flex-wrap: wrap; gap: 8px 24px; }
    @media (max-width: 860px) { .platforms-grid { grid-template-columns: 1fr; } }
    @media (max-width: 720px) { main { padding-top: 42px; } .product { grid-template-columns: 1fr; } .product-art { min-height: 180px; grid-row: 1; } .steps { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <header><div class="wrap nav"><a class="brand" href="/"><b>✦</b> meApps</a><a class="back" href="/">กลับหน้าแรก</a></div></header>
  <main class="wrap">
    <span class="eyebrow">Windows Installer</span>
    <h1>ดาวน์โหลดตัวติดตั้ง meApps สำหรับ Windows</h1>
    <p class="intro">ตัวติดตั้ง Windows 64 บิต ไฟล์เดียว (.exe Setup) สำหรับ meApps Suite เมื่อติดตั้งแล้ว คุณจะสามารถเข้าถึงและใช้งานทุกสตูดิโอได้อย่างสมบูรณ์แบบบนเครื่องของคุณ</p>
    <section class="product" aria-labelledby="product-title">
      <div class="product-info">
        <h2 id="product-title">meApps สำหรับ Windows (.exe Setup)</h2>
        <p>รองรับ Windows 10/11 แบบ 64 บิต ติดตั้งครั้งเดียวเพื่อเข้าถึงทุกสตูดิโอและเครื่องมือประมวลผลไฟล์บนเครื่อง</p>
        <span class="filename" id="release-filename">${filename}</span>
        <div class="status" id="release-status">พร้อมดาวน์โหลด · ${version}</div>
        <div>
          <a id="download-exe" class="download" href="${downloadUrl}">ดาวน์โหลดตัวติดตั้ง Windows 64 บิต</a>
        </div>
        <div style="margin-top: 12px;">
          <button type="button" id="btn-open-smartscreen" class="secondary" style="background: none; border: none; cursor: pointer; padding: 0; font-size: 14px; text-decoration: underline;">
            ⓘ วิธีเปิดใช้งานหาก Windows SmartScreen แจ้งเตือน
          </button>
        </div>
        <div class="meta" id="release-meta">${sizeMb} · SHA-256 ${sha256}</div>
        ${winChannel.manualOnly === true ? `<div class="meta">ตัวติดตั้งรุ่นนี้ใช้ติดตั้งและอัปเดตด้วยตนเอง และยังไม่มีลายเซ็นดิจิทัลของผู้เผยแพร่ Windows อาจแสดงคำเตือน SmartScreen</div>` : ''}
      </div>
      <div class="product-art" aria-hidden="true"></div>
    </section>
    <section class="steps" aria-label="ขั้นตอนการติดตั้ง">
      <div class="step"><strong>1. ดาวน์โหลด</strong><p>ใช้ปุ่มดาวน์โหลดเพื่อรับไฟล์ตัวติดตั้ง ${filename} รุ่นทางการที่ผ่านการตรวจ SHA-256</p></div>
      <div class="step"><strong>2. ติดตั้ง</strong><p>เปิดไฟล์เพื่อเริ่มการติดตั้งลงเครื่อง (เลือกติดตั้งสำหรับผู้ใช้ปัจจุบันได้โดยไม่ต้องใช้สิทธิ์แอดมิน)</p></div>
      <div class="step"><strong>3. เปิดใช้งาน</strong><p>เปิด meApps จาก Start Menu หรือ Desktop Shortcut เพื่อเริ่มสร้างสรรค์งานแบบออฟไลน์ 100%</p></div>
    </section>

    <section class="platforms-section" id="multi-platform-downloads" aria-labelledby="multi-platform-title">
      <div class="platforms-header">
        <span class="eyebrow">Multi-Platform Distribution</span>
        <h2 id="multi-platform-title">ดาวน์โหลดสำหรับแพลตฟอร์มอื่น</h2>
        <p>ใช้งาน meApps ได้ทุกอุปกรณ์ ทั้ง macOS, Linux, iOS และ Android ผ่านตัวติดตั้งเนทีฟ เว็บแอป PWA และคลัง AltStore / SideStore</p>
      </div>
      <div class="platforms-grid">
        <article class="platform-card" data-platform-card="macos">
          <div class="platform-card-head">
            <h3>🍎 macOS</h3>
            <span class="platform-badge" id="macos-badge">${escHtml(macBadge)}</span>
          </div>
          <p>แพ็กเกจติดตั้งแบบ <strong>.dmg</strong> สำหรับ Apple Silicon (M1–M4) และ Universal macOS</p>
          <div class="platform-note">
            <strong>วิธีเปิดหาก macOS Gatekeeper แจ้งเตือน:</strong>
            ไปที่ <em>System Settings → Privacy &amp; Security → Open Anyway</em> หรือรันคำสั่งใน Terminal:
            <code>xattr -cr /Applications/meApps.app</code>
          </div>
          <div class="platform-actions">
            <a id="download-macos" class="btn-outline" href="${escHtml(macDownloadUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(macCtaText)}</a>
          </div>
        </article>

        <article class="platform-card" data-platform-card="linux">
          <div class="platform-card-head">
            <h3>🐧 Linux</h3>
            <span class="platform-badge" id="linux-badge">${escHtml(linuxBadge)}</span>
          </div>
          <p>รองรับแพ็กเกจ <strong>.AppImage</strong> (พกพาไม่ต้องติดตั้ง) และ <strong>.deb</strong> สำหรับ Ubuntu / Debian</p>
          <div class="platform-note">
            <strong>หมายเหตุการเปิดใช้งาน AppImage:</strong>
            กำหนดสิทธิ์รันไฟล์ก่อนเปิดใช้งานครั้งแรก:
            <code>chmod +x meApps*.AppImage &amp;&amp; ./meApps*.AppImage</code>
          </div>
          <div class="platform-actions">
            <a id="download-linux" class="btn-outline" href="${escHtml(linuxDownloadUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(linuxCtaText)}</a>
          </div>
        </article>

        <article class="platform-card" data-platform-card="mobile">
          <div class="platform-card-head">
            <h3>📱 iOS &amp; Android</h3>
            <span class="platform-badge">PWA + AltStore / SideStore</span>
          </div>
          <p>เพิ่มเว็บแอป meApps ลงหน้าจอโฮมได้ทันที หรือเพิ่มคลัง iOS Source สำหรับติดตั้ง .ipa แบบ 1-Tap</p>
          <div class="source-copy-box">
            <code id="ios-source-url">${iosSourceUrl}</code>
            <button type="button" id="btn-copy-ios-source" class="btn-outline" style="min-height: 32px; padding: 4px 10px;">คัดลอก</button>
          </div>
          <div class="platform-actions">
            <a id="open-pwa-home" class="btn-outline" href="/">📲 เปิด Web App (Add to Home Screen)</a>
            <a id="open-altstore-source" class="btn-outline" href="${altStoreUrl}">➕ AltStore</a>
            <a id="open-sidestore-source" class="btn-outline" href="${sideStoreUrl}">➕ SideStore</a>
          </div>
        </article>
      </div>
    </section>

    <!-- Modal คำแนะนำ Windows SmartScreen -->
    <div id="smartscreen-modal-overlay" style="display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.75); backdrop-filter: blur(4px); z-index: 1000; align-items: center; justify-content: center; padding: 20px;">
      <div style="background: #1b2330; border: 1px solid #3b4656; border-radius: 14px; max-width: 500px; width: 100%; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
          <h3 style="margin: 0; font-size: 18px; color: #f1e1b9;">คำแนะนำ Windows SmartScreen</h3>
          <button type="button" id="btn-close-smartscreen" style="background: none; border: none; color: #abb9ca; font-size: 20px; cursor: pointer;">✕</button>
        </div>
        <p style="font-size: 14px; color: #c9d2df; line-height: 1.6;">
          หาก Windows SmartScreen แจ้งเตือน <em>"Windows protected your PC"</em> เนื่องจากเป็นโปรแกรมเปิดตัวใหม่:
        </p>
        <ol style="font-size: 14px; color: #abb9ca; line-height: 1.8; margin-left: 20px; margin-bottom: 16px;">
          <li>คลิก <strong>More info (ข้อมูลเพิ่มเติม)</strong></li>
          <li>คลิก <strong>Run anyway (เรียกใช้ต่อไป)</strong></li>
        </ol>
        <p style="font-size: 13px; color: #8b949e; margin: 0;">
          ใช้ไฟล์จากหน้าดาวน์โหลดทางการ และตรวจว่า SHA-256 ของไฟล์ตรงกับค่าที่แสดงก่อนเปิด
        </p>
      </div>
    </div>
  </main>
  <footer><div class="wrap"><span>meApps · Official Windows Installer</span><a href="/privacy/">นโยบายความเป็นส่วนตัว</a></div></footer>
  <script>
    const status = document.getElementById('release-status');
    const button = document.getElementById('download-exe');
    const meta = document.getElementById('release-meta');
    const filenameEl = document.getElementById('release-filename');
    const smModal = document.getElementById('smartscreen-modal-overlay');
    const btnOpenSm = document.getElementById('btn-open-smartscreen');
    const btnCloseSm = document.getElementById('btn-close-smartscreen');
    if (btnOpenSm && smModal) btnOpenSm.onclick = () => { smModal.style.display = 'flex'; };
    if (btnCloseSm && smModal) btnCloseSm.onclick = () => { smModal.style.display = 'none'; };
    if (smModal) smModal.onclick = (e) => { if (e.target === smModal) smModal.style.display = 'none'; };

    const btnCopyIos = document.getElementById('btn-copy-ios-source');
    const iosSourceEl = document.getElementById('ios-source-url');
    if (btnCopyIos && iosSourceEl) {
      const markCopied = () => {
        btnCopyIos.textContent = '✓ คัดลอกแล้ว';
        setTimeout(() => { btnCopyIos.textContent = 'คัดลอก'; }, 2000);
      };
      const fallbackCopy = (text) => {
        if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          if (typeof document.execCommand === 'function' && document.execCommand('copy')) {
            markCopied();
          }
        } catch {}
        document.body.removeChild(ta);
      };
      btnCopyIos.onclick = () => {
        const text = iosSourceEl.textContent || '${iosSourceUrl}';
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).then(markCopied).catch(() => fallbackCopy(text));
        } else {
          fallbackCopy(text);
        }
      };
    }

    // Verified catalog fallback and runtime synchronization
    const catalogUrl = '/catalog/v2.json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const macBtn = document.getElementById('download-macos');
    const macBadgeEl = document.getElementById('macos-badge');
    const linuxBtn = document.getElementById('download-linux');
    const linuxBadgeEl = document.getElementById('linux-badge');

    fetch(catalogUrl, { signal: controller.signal })
      .then(res => {
        if (!res.ok) throw new Error('Catalog lookup failed');
        return res.json();
      })
      .then(catalog => {
        const prod = (catalog.products || []).find(p => p.id === 'mecraft');
        const channels = prod?.channels || [];
        const win = channels.find(c => c.platform === 'windows');
        if (win && win.url) {
          const url = new URL(win.url);
          if (url.hostname === 'github.com' && /^\/methastrategy\/(?:meCraft|meApps)\/releases\/download\/[^/]+\/[^/]+\.(exe|msi)$/i.test(url.pathname)) {
            button.href = url.href;
            button.textContent = 'ดาวน์โหลดตัวติดตั้ง Windows 64 บิต';
            const fName = url.pathname.split('/').pop() || 'meCraft-setup.exe';
            if (filenameEl) filenameEl.textContent = fName;
            status.textContent = 'พร้อมดาวน์โหลด · ' + (win.version || '${version}');
            const sMb = typeof win.sizeBytes === 'number' ? (win.sizeBytes / 1048576).toFixed(1) + ' MB' : '${sizeMb}';
            const dG = win.sha256 ? ' · SHA-256 ' + win.sha256 : '';
            meta.textContent = sMb + dG;
          }
        }
        const mac = channels.find(c => c.platform === 'macos');
        if (mac && mac.url && macBtn) {
          const macUrl = new URL(mac.url);
          if (macUrl.hostname === 'github.com' && /^\/methastrategy\/(?:meCraft|meApps)\/releases\/download\/[^/]+\/[^/]+\.dmg$/i.test(macUrl.pathname)) {
            macBtn.href = macUrl.href;
            macBtn.textContent = 'ดาวน์โหลด macOS (.dmg)';
            if (macBadgeEl && mac.version) {
              macBadgeEl.textContent = 'v' + mac.version + ' · ' + (mac.arch || 'universal');
            }
          }
        }
        const linux = channels.find(c => c.platform === 'linux');
        if (linux && linux.url && linuxBtn) {
          const linuxUrl = new URL(linux.url);
          if (linuxUrl.hostname === 'github.com' && /^\/methastrategy\/(?:meCraft|meApps)\/releases\/download\/[^/]+\/[^/]+\.(AppImage|deb)$/i.test(linuxUrl.pathname)) {
            linuxBtn.href = linuxUrl.href;
            linuxBtn.textContent = 'ดาวน์โหลด Linux (.AppImage)';
            if (linuxBadgeEl && linux.version) {
              linuxBadgeEl.textContent = 'v' + linux.version + ' · ' + (linux.arch || 'x64');
            }
          }
        }
      })
      .catch(() => {
        // Static pre-rendered fallback remains fully active and clickable
        status.textContent = 'พร้อมดาวน์โหลด · ${version}';
      })
      .finally(() => clearTimeout(timer));
  </script>
</body>
</html>`;

const targets = [
  path.join(root, 'public/downloads.html'),
  path.join(root, 'public/downloads/index.html'),
  path.join(root, 'dist/downloads.html'),
  path.join(root, 'dist/downloads/index.html'),
];
for (const target of targets) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html, 'utf8');
  console.log('Generated ' + target);
}
