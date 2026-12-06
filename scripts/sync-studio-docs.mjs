import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_REPO_MAP } from './app-repo-map.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = fs.realpathSync(path.resolve(__dirname, '..'));

const registryPath = path.join(rootDir, 'catalog', 'registry.json');
const rootLicensePath = path.join(rootDir, 'LICENSE');
const brandingDir = path.join(rootDir, 'public', 'branding');

const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
const productsById = new Map(registry.products.map(p => [p.id, p]));
const licenseText = fs.readFileSync(rootLicensePath, 'utf8');

const ASSET_PREFIX_MAP = {
  medocs: 'medoc',
  meide: 'in-device-engine',
  mesheet: 'mecraft-suite',
  medeck: 'mecraft-suite',
};

function copyStudioBrandingAssets(appPath, appFolder) {
  const prefix = ASSET_PREFIX_MAP[appFolder] || appFolder;
  const targetDir = path.join(appPath, '.github', 'assets');
  fs.mkdirSync(targetDir, { recursive: true });

  const bannerSrc = path.join(brandingDir, `${prefix}-wide.webp`);
  const iconSrc = path.join(brandingDir, `${prefix}.png`);

  let hasBanner = false;
  let hasIcon = false;

  if (fs.existsSync(bannerSrc)) {
    fs.copyFileSync(bannerSrc, path.join(targetDir, 'banner.webp'));
    hasBanner = true;
  }
  if (fs.existsSync(iconSrc)) {
    fs.copyFileSync(iconSrc, path.join(targetDir, 'icon.png'));
    hasIcon = true;
  }
  return { hasBanner, hasIcon };
}

function buildStudioReadme(item, product, pkg, assets) {
  const appFolder = path.basename(item.appDir);
  const status = product?.status ?? 'preview';
  const version = product?.version ?? pkg.version ?? '1.0.0';
  const displayName = product?.name ?? item.localHubFolder;
  const repoSlug = item.repo;
  const webPath = `/${appFolder}/`;
  const webChannel = (product?.channels || []).find(ch => ch.platform === 'web');
  const webUrl = webChannel?.url || `https://mecrafts.vercel.app${webPath}`;

  const statusBadge =
    status === 'active'
      ? `[![Status](https://img.shields.io/badge/Status-Active%20v${encodeURIComponent(version)}-10b981?style=for-the-badge)](${webUrl})`
      : `[![Status](https://img.shields.io/badge/Status-Preview%20Shell%20v${encodeURIComponent(version)}-f59e0b?style=for-the-badge)](${webUrl})`;

  const winChannel = (product?.channels || []).find(ch => ch.platform === 'windows');
  const specsEn = (product?.specs?.en || []);
  const specsTh = (product?.specs?.th || []);
  const maxRows = Math.max(specsEn.length, specsTh.length);
  const specRows = Array.from({ length: maxRows }, (_, i) =>
    `| ${specsEn[i] ?? '—'} | ${specsTh[i] ?? '—'} |`
  ).join('\n');

  const formats = (product?.supportedFormats || []).map(f => `\`${f}\``).join(' · ') || '`Web / Desktop`';

  const statusNotice =
    status === 'active'
      ? winChannel
        ? `> **Active Production Studio:** Available on Web ([${webUrl}](${webUrl})) and Windows (\`${path.basename(winChannel.url)}\` via [meCraft Releases](https://github.com/methastrategy/meCraft/releases)).`
        : `> **Active Web Studio:** Available directly on Web ([${webUrl}](${webUrl})) with 100% client-side in-device execution.`
      : `> [!NOTE]\n> **Preview Shell:** Currently a UI/UX workbench built on \`@mecraft/studio-shell\` and \`@mecraft/ui-tokens\`. Standalone Windows installers are not yet published for this preview studio.`;

  const heroHeader = [
    assets.hasBanner
      ? `<p align="center">\n  <img src="./.github/assets/banner.webp" alt="${displayName} Banner" width="100%" />\n</p>`
      : '',
    `<div align="center">`,
    assets.hasIcon
      ? `  <img src="./.github/assets/icon.png" alt="${displayName} Icon" width="84" height="84" />`
      : '',
    `  <h1>${displayName}</h1>`,
    `  <p><strong>${product?.tagline?.en ?? `${displayName} — Private-First Studio`}</strong></p>`,
    `  <p>${product?.tagline?.th ?? ''}</p>`,
    `  <p>`,
    `    ${statusBadge}`,
    `    <a href="${webUrl}"><img src="https://img.shields.io/badge/Web%20Studio-Open%20App-6366f1?style=for-the-badge&logo=vercel&logoColor=white" alt="Web Studio" /></a>`,
    `    <a href="https://github.com/methastrategy/meCraft"><img src="https://img.shields.io/badge/Monorepo-methastrategy%2FmeCraft-0f172a?style=for-the-badge&logo=github" alt="Monorepo" /></a>`,
    `    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-eab308?style=for-the-badge" alt="MIT License" /></a>`,
    `  </p>`,
    `</div>`,
  ].filter(Boolean).join('\n');

  return `${heroHeader}

${statusNotice}

---

## 📌 Overview

${product?.description?.en ?? ''}

${product?.description?.th ?? ''}

${maxRows > 0 ? `### ✨ Capabilities

| English | ภาษาไทย |
| :--- | :--- |
${specRows}` : ''}

- **Supported Formats:** ${formats}
- **Privacy Standard:** 100% In-Device RAM Execution — zero cloud uploads, zero telemetry.
- **Repository Mirror:** [\`${repoSlug}\`](https://github.com/${repoSlug}) (synced from [\`methastrategy/meCraft\`](https://github.com/methastrategy/meCraft/tree/main/${item.appDir}))

---

## 🛠️ Build & Development

This studio shares workspace packages (\`@mecraft/core-bridge\`, \`@mecraft/ui-tokens\`, \`@mecraft/studio-shell\`) from the main **meCraft** monorepo. To install dependencies and run locally, clone the monorepo:

\`\`\`bash
git clone https://github.com/methastrategy/meCraft.git
cd meCraft
npm install

# Run Web Dev Server
npm run dev --workspace=${pkg.name}

# Typecheck
npm run typecheck --workspace=${pkg.name}
\`\`\`

---

## 📄 License

Licensed under the **[MIT License](LICENSE)** — Copyright (c) 2026 Metha / methastrategy.
`;
}

let updated = 0;
for (const item of APP_REPO_MAP) {
  const appPath = path.join(rootDir, item.appDir);
  if (!fs.existsSync(appPath)) {
    console.warn(`⚠️ Skipping missing app dir: ${item.appDir}`);
    continue;
  }

  const appFolder = path.basename(item.appDir);
  const pkg = JSON.parse(fs.readFileSync(path.join(appPath, 'package.json'), 'utf8'));
  const product = productsById.get(appFolder);
  const assets = copyStudioBrandingAssets(appPath, appFolder);

  fs.writeFileSync(path.join(appPath, 'LICENSE'), licenseText, 'utf8');
  fs.writeFileSync(path.join(appPath, 'README.md'), buildStudioReadme(item, product, pkg, assets), 'utf8');
  console.log(`✅ [sync-studio-docs] Updated ${item.appDir}/README.md, LICENSE & .github/assets (${product?.status ?? 'preview'})`);
  updated++;
}

console.log(`\n✨ [sync-studio-docs] Decorated and synchronized ${updated} studio repositories.`);
