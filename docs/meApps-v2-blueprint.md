# meApps v2 Master Blueprint — Dual-Mode Multi-Platform Hub & iOS IPA Distribution

> **Status:** Approved Blueprint (Phase 1 Active)  
> **Scope:** Web Portal & PWA (`meapps.vercel.app`), Desktop Launcher (`Windows` / `macOS` / `Linux`), Unified Catalog (`v2` + `v1`), iOS `.ipa` Distribution (Sideload + OTA), and Cloudflare R2 Storage.

---

## 1. Executive Architecture (Dual-Mode Hub)

`meApps` evolves from a Windows-only Creative Suite Launcher into a **Dual-Mode Multi-Platform Hub**:
1. **meApps Studios (1st-Party):** All internal creative/document/engineering studios (`mePDF`, `mePhoto`, `meDocs`, `meIDE`, `meDrop`, etc.) running locally in browser/PWA or via Tauri desktop.
2. **App & Game Library (Multi-Platform Downloads):** A curated distribution hub for desktop installers (`.exe`, `.msi`, `.dmg`, `.pkg`, `.AppImage`, `.deb`), Android (`.apk`), and iOS (`.ipa` + AltStore/SideStore/TrollStore feed + signed OTA `itms-services://`).

```mermaid
flowchart TD
    Studios["catalog/registry.json\n(1st-Party meApps Studios)"] --> Build["scripts/build-catalog.js\nValidate & Merge"]
    Library["catalog/library.json\n(App & Game Library)"] --> Build
    Ingest["scripts/ingest-package.mjs\nSHA-256 + IPA Plist + R2 Cmd"] --> Library

    Build --> V2["public/catalog/v2.json\n(Unified Dual-Mode Catalog)"]
    Build --> V1["public/catalog/v1.json\n(Legacy Windows Launcher Compat)"]
    Build --> IosFeeds["scripts/build-ios-feeds.js"]

    IosFeeds --> Source["public/ios/source.json\n(AltStore / SideStore / Feather)"]
    IosFeeds --> Plist["public/ios/manifests/*.plist\n(Signed OTA itms-services://)"]

    V2 --> WebPWA["meApps Web & PWA\n(Vercel + Service Worker)"]
    V2 --> Desktop["meApps Desktop Launcher\n(Tauri v2: Win / macOS / Linux)"]
    Source --> IosClients["iOS Sideload Clients\n(AltStore / SideStore / TrollStore)"]
    Plist --> SafariOTA["iOS Safari OTA Install\n(Signed Enterprise / Ad-Hoc)"]

    R2["Cloudflare R2 + Mirrors\n(Zero-Egress Binary Storage)"] --> WebPWA
    R2 --> Desktop
    R2 --> IosClients
    R2 --> SafariOTA
```

---

## 2. Extended Catalog v2 Schema

Both `catalog/registry.json` (`section: "studio"`) and `catalog/library.json` (`section: "library"`) share a single validated schema in `scripts/build-catalog.js` and `launcher/src/catalog.ts`, keeping `v1.json` 100% backwards-compatible for legacy Windows launchers.

### Product Fields
| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `id` | `string` (`^[a-z0-9][a-z0-9-]{1,31}$`) | Yes | Unique slug across both `registry.json` and `library.json`. |
| `section` | `'studio' \| 'library'` | Auto | Defaults to `'studio'` for `registry.json` and `'library'` for `library.json`. |
| `name` | `string` | Yes | Display name. |
| `category` | Enum | Yes | `document`, `photo`, `vector`, `video`, `audio`, `utility`, `game`, `mobile-app`, `developer`, `tools`. |
| `status` | `'active' \| 'preview' \| 'in-dev'` | Yes | `in-dev` products cannot expose install/launch channels. |
| `version` | `string` | Yes | Latest display version. |
| `publisher` | `string` | No | Developer or publisher name (used in Library & AltStore `developerName`). |
| `bundleId` | `string` | No | Default iOS/macOS/Android bundle identifier (e.g., `com.example.app`). |
| `minOsVersion` | `string` | No | Minimum OS version (e.g., `15.0` for iOS). |
| `sideloadNotes` | `{ en: string; th: string }` | No | App-specific sideload instructions or caveats. |
| `channels` | `CatalogChannel[]` | Yes | Platform-specific distribution channels. |

### Channel Fields & Limits
- **Platforms:** `web`, `windows`, `macos`, `linux`, `ios`, `android`.
- **Channel Types:**
  - Web & Stores: `web-app`, `app-store`, `testflight`, `google-play`.
  - Direct Downloads (require `arch`, `sizeBytes` up to **4 GB**, `sha256`, HTTPS `url`): `windows-exe`, `windows-msi`, `macos-dmg`, `macos-pkg`, `linux-appimage`, `linux-deb`, `ios-ipa`, `ios-ota`, `android-apk`, `archive-zip`.
- **iOS OTA & Mirror Fields:**
  - `signed` (`boolean`): `true` when the `.ipa` carries a valid Enterprise/Ad-Hoc signature for `itms-services://`.
  - `bundleId` (`string`): Overrides product-level `bundleId` per channel. Required for `ios-ota`.
  - `manifestUrl` (`string`, HTTPS): Optional custom `.plist` URL; auto-generated at `/ios/manifests/<id>.plist` when `signed: true`.
  - `mirrorUrls` (`string[]`, HTTPS): Fallback download mirrors.

---

## 3. 3-Tier iOS `.ipa` Web Installation Architecture

Because iOS Safari and Home Screen PWAs cannot natively install unsigned `.ipa` binaries directly, meApps implements a **Progressive 3-Tier Delivery** model:

1. **Tier 1 — Direct `.ipa` + Built-In Sideload Guide (Always Available, Free):**
   - Users download the verified `.ipa` (with SHA-256 checksum) directly from R2/mirrors.
   - UI provides step-by-step guides for **Sideloadly** (PC/Mac), **AltStore / SideStore**, **TrollStore**, and **ESign / Feather**.
2. **Tier 1.5 — 1-Tap Sideload Repo Feed (`/ios/source.json`):**
   - `scripts/build-ios-feeds.js` auto-generates an AltStore/SideStore/Feather-compatible v2 JSON source at `https://meapps.vercel.app/ios/source.json`.
   - Web buttons trigger deep links (`altstore://source?url=...`, `sidestore://source?url=...`) so users can subscribe once and install/update any `.ipa` from meApps in one tap.
3. **Tier 2 — Ready-to-Activate Direct Safari OTA (`itms-services://`):**
   - When a channel has `signed: true` (or `type: "ios-ota"`) and `bundleId`, `build-ios-feeds.js` generates `public/ios/manifests/<id>.plist`.
   - Safari triggers `itms-services://?action=download-manifest&url=https://meapps.vercel.app/ios/manifests/<id>.plist` for native 1-tap iOS installation without a PC.

---

## 4. Cloudflare R2 + External Mirrors Storage Architecture

Vercel hosts only static web assets, catalog JSON, and `.plist` manifests. Large binaries (`.ipa`, `.apk`, `.exe`, `.dmg`, `.AppImage`) live on **Cloudflare R2** (10 GB free storage, zero egress fees) or external HTTPS mirrors (e.g., GitHub Releases):

```text
r2://<bucket>/
  ios/<id>/<version>/<filename>.ipa
  android/<id>/<version>/<filename>.apk
  windows/<id>/<version>/<filename>.exe
  macos/<id>/<version>/<filename>.dmg
  linux/<id>/<version>/<filename>.AppImage
```

**Requirements:**
- Public custom domain or R2 `pub-*.r2.dev` endpoint over valid **HTTPS** (mandatory for iOS `itms-services://` and `AltStore`).
- CORS policy allowing `GET`/`HEAD` from `https://meapps.vercel.app`.
- Ingestion workflow via `npm run ingest -- --file <path> --url <https-url>` (`scripts/ingest-package.mjs`), which computes `sizeBytes` and `sha256`, extracts `.ipa` metadata (`CFBundleIdentifier`, `CFBundleShortVersionString`, `MinimumOSVersion`, provisioning presence) using `jszip`, updates `catalog/library.json`, and outputs the exact `wrangler r2 object put` command.

---

## 5. Cross-Platform Desktop Launcher Plan (Phase 3)

Currently `launcher/src-tauri/` targets Windows (`MachineGuid`, `update_worker.ps1`, NSIS `.exe`). Phase 3 will generalize the Tauri v2 backend:
1. **`account_storage.rs`:** Abstract `read_machine_guid()` using `#[cfg(target_os = "...")]` (Windows Registry `MachineGuid`, macOS `ioreg` `IOPlatformUUID`, Linux `/etc/machine-id`).
2. **`launcher_update.rs`:** Dispatch OS-appropriate installers (`.exe`/`.msi` on Windows, `.dmg` on macOS, `.AppImage`/`.deb` on Linux).
3. **GitHub Actions Build Matrix (`.github/workflows/launcher-desktop.yml`):** Build on `windows-latest`, `macos-latest` (`universal-apple-darwin` or `aarch64`/`x86_64`), and `ubuntu-latest` (`.AppImage` + `.deb`), publishing all installers to GitHub Releases / R2 and `catalog/registry.json`.

---

## 6. Phased Delivery Roadmap

| Phase | Scope | Status |
| :--- | :--- | :---: |
| **Phase 1: Core Architecture & Feeds** | Master Blueprint, `catalog/library.json`, extended `build-catalog.js` & `catalog.ts`, `build-ios-feeds.js` (`source.json` + `.plist`), `ingest-package.mjs` CLI, PWA Service Worker (`/sw.js`), Vercel headers, unit tests. | **Done** |
| **Phase 2: Dual-Mode Storefront UI** | Separate **Studios** vs **App & Game Library** tabs, OS auto-detection (Windows/macOS/Linux/iOS/Android), iOS 3-tier Install & Sideload modal, Mobile bottom nav & Add-to-Home-Screen prompt. | **Done** |
| **Phase 3: Cross-Platform Launcher** | Rust `#[cfg(target_os)]` refactors in `launcher/src-tauri/` + GitHub Actions 3-OS release pipeline (`.github/workflows/launcher-desktop.yml`). | **Done** |
| **Phase 4: R2 Storage & Batch Ingest** | Live Cloudflare R2 bucket setup, custom CDN domain, and batch ingestion of `.ipa` / desktop library packages. | **Ready / Next** |
