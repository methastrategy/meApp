<p align="center">
  <img src="assets/branding/github-social-preview.png" alt="meApp Master Suite — Autonomous Creative & Document Workstation" width="100%" style="border-radius: 12px; box-shadow: 0 16px 36px rgba(0,0,0,0.6);" />
</p>

# 🚀 meApp — The Private-First Suite Hub & 18 Creative Studios for Windows

> **Executive Suite Hub & App Store + Standalone meIDE Studio (AI IDE) + 18 Creative Studios.**  
> Built with **Tauri v2 (Rust), Vite, TypeScript, Web Workers, Canvas API, and WebAssembly**.

[![Official Web Portal](https://img.shields.io/badge/Web%20Portal-mecrafts.vercel.app-6366f1?style=for-the-badge&logo=vercel&logoColor=white)](https://mecrafts.vercel.app)
[![CI/CD](https://github.com/methastrategy/meCraft/actions/workflows/pull-request.yml/badge.svg)](https://github.com/methastrategy/meCraft/actions/workflows/pull-request.yml)
[![GitHub Release](https://img.shields.io/badge/Release-v1.0.0-emerald?style=for-the-badge&logo=github)](https://github.com/methastrategy/meCraft/releases)
[![GitHub Stars](https://img.shields.io/github/stars/methastrategy/meCraft?style=for-the-badge&logo=github)](https://github.com/methastrategy/meCraft/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/methastrategy/meCraft?style=for-the-badge&logo=github)](https://github.com/methastrategy/meCraft/network)
[![Tauri v2](https://img.shields.io/badge/Desktop-Tauri%20v2%20(Rust)-ea580c?style=for-the-badge&logo=tauri)](https://tauri.app/)
[![Client-Side Privacy](https://img.shields.io/badge/Privacy-100%25%20On--Device-blue?style=for-the-badge&logo=shield)](SECURITY.md)
[![Tests Passing](https://img.shields.io/badge/Tests-502%2B%20Passing-brightgreen?style=for-the-badge&logo=vitest)](https://vitest.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)](LICENSE)

---

### 🌐 Quick Access
- 🏰 **Official meApp Suite Hub (App Store & Downloader):** [https://mecrafts.vercel.app](https://mecrafts.vercel.app)
   The portal assembles web releases from the standalone Launcher and Studio repositories.
- 💻 **meIDE AI IDE Studio (Standalone Web IDE):** [https://mecrafts.vercel.app/meide/](https://mecrafts.vercel.app/meide/)
- 📄 **mePDF Web Studio:** [https://mecrafts.vercel.app/mepdf/](https://mecrafts.vercel.app/mepdf/)
- 🪄 **mePhoto Web Studio:** [https://mecrafts.vercel.app/mephoto/](https://mecrafts.vercel.app/mephoto/)
- 🍩 **meDrop Radial Converter (Zero-Window HUD):** [https://mecrafts.vercel.app/medrop/](https://mecrafts.vercel.app/medrop/)
- 📝 **[meDocs Office Studio](https://mecrafts.vercel.app/medocs/)** (Standalone Repo: [`methastrategy/meDocs`](https://github.com/methastrategy/meDocs)) — Sarabun & Thai Gov Templates
- 📊 **meSheet Studio (=BAHTTEXT & Formulas):** [https://mecrafts.vercel.app/mesheet/](https://mecrafts.vercel.app/mesheet/)
- 📽️ **meDeck Studio (Thai Typography Slides):** [https://mecrafts.vercel.app/medeck/](https://mecrafts.vercel.app/medeck/)
- 💾 **meApp สำหรับ Windows:** [หน้า Downloads](https://mecrafts.vercel.app/downloads/) แสดงปุ่ม `mecraft.exe` สำหรับตัวโปรแกรม Windows ไฟล์เดียว เมื่อมีรุ่นที่เผยแพร่จริง โปรแกรมย่อยที่พร้อมใช้งานจัดการผ่าน Library ใน meApp

---

## ⚡ Keyboard Shortcuts & Quick Navigation

| Action | Shortcut | Description |
| :--- | :--- | :--- |
| **Direct File Save** | `Ctrl + S` | Direct disk write via File System API & dirty state `●` clearing |
| **Open Folder** | `Ctrl + K Ctrl + O` | Opens real local directory into Explorer pane |
| **Open File** | `Ctrl + O` | Open local file into editor |
| **New File** | `Ctrl + N` | Create new file in workspace |
| **Toggle Split Preview** | Click 📖 Preview | Real-time KaTeX math & GitHub-flavored Markdown preview |
| **Toggle AI Copilot** | Click ✨ AI Copilot | 100% In-Device RAM Copilot dock |
| **Toggle Terminal** | Click 💻 Terminal | Integrated terminal and command runner |
| **Switch to Studios** | Click 📦 Studios | Access all 18 Thai Mythology Guardian Studios |

---

## 📚 Documentation Index
- 🏗️ **[meApp Blueprint](docs/meApp-architecture.md)** — Architecture, website structure, release plan, and studio register
- 🎨 **[Design System Specification](docs/DESIGN_SYSTEM.md)** — Neue Klasse Luxury Dark Studio, OKLCH Tokens, Thai-Latin Typography
- 🤝 **[Contributing Guidelines](CONTRIBUTING.md)** — Local Setup, Quality Gates, and Branch Conventions
- 📝 **[Changelog](CHANGELOG.md)** — Semantic Versioning Release Notes
- 🔒 **[Privacy Policy](https://mecrafts.vercel.app/privacy/)** · **[Report a security vulnerability](SECURITY.md)**
- 📄 **[License (MIT)](LICENSE)** — Open Source License

---

## 🌟 The meApp Ecosystem

**meApp** is a private-by-design desktop & web software suite that eliminates cloud dependency. All operations—from heavy multi-gigabyte PDF restructuring to sub-pixel document deskewing and OCR text layer injection—execute **100% inside your local CPU/GPU sandbox**. No servers, no subscriptions, no tracking, and zero byte leakage.

```mermaid
flowchart TD
    subgraph UI_Tokens["Design Architecture"]
        Tokens["@mecraft/ui-tokens\n(OLED Dark Theme, Thai-Latin Typography, CSS Tokens)"]
    end

    subgraph Core_Engines["High-Performance Core Packages"]
        Bridge["@mecraft/core-bridge\n(Universal IPC, Catalog, ClipBus, History)"]
        PhotoCore["@mecraft/photo-core\n(4-Point Homography, Otsu Binarizer, Filter Pipeline)"]
    end

    subgraph App_Suite["meApp Application Suite"]
        Launcher["🚀 meApp Launcher Hub\n(Desktop Window Manager & Web Portal)"]
        PDF["📄 mePDF Studio\n(Lossless Compression, AES-256, OCR, Merge/Split)"]
        Photo["🪄 mePhoto Studio\n(CamScanner-Grade Magic Color, Non-Destructive Deskew)"]
        Drop["🍩 meDrop Radial Converter\n(Zero-Window Radial Drag & Drop File Converter HUD)"]
        Doc["📝 meDocs Studio\n(Distraction-Free Typewriter, KaTeX & Mermaid Studio)"]
        Vector["📐 meVector (Roadmap)\n(Bézier SVG/PDF Graphic Workbench)"]
    end

    Tokens --> Launcher
    Tokens --> PDF
    Tokens --> Photo
    Tokens --> Drop
    Tokens --> Doc

    Bridge --> Launcher
    Bridge --> PDF
    Bridge --> Photo
    Bridge --> Drop
    Bridge --> Doc

    PhotoCore --> Photo
    PhotoCore --> PDF
    PhotoCore --> Drop
```

---

## ⚖️ Engineering Invariants & Non-Negotiables (กฎเหล็กที่ไม่สามารถประนีประนอมได้)

1. **🛡️ 100% In-Browser & Local Sandbox Invariant:**
   All document processing (PDF parsing, OCR, image deskew, and encryption) MUST execute on the local client device. Never transmit document bytes or images to remote servers.
2. **🪶 Memory Ceiling & LRU Cache Invariant:**
   DOM and JS heap memory must remain below 180MB when working on 100-page documents. The LRU thumbnail cache evicts pages at 120 items to eliminate iOS Safari canvas memory crashes.
3. **🇹🇭 Thai-Latin Mixed-Script Typography Invariant:**
   Latin typefaces MUST precede Thai fonts (`'Plus Jakarta Sans', 'Inter', 'IBM Plex Sans Thai'`). Thai text requires `letter-spacing: 0` and `line-height >= 1.70` to prevent diacritic clipping.
4. **⚡ 120fps Compositor-Only Motion Invariant:**
   All animations must bind to `transform` and `opacity` only. Never animate layout-triggering properties (`width`, `height`, `top`, `left`, `margin`).
5. **👆 Decoupled 44px Hit-Target Invariant:**
   Touch interactive targets on mobile and tablets must provide a minimum bounding hit-box of $\ge 44 \times 44\text{ px}$.
6. **📦 Zero-Defect Monorepo Quality Gate:**
   Run the tests and typecheck in the repository that owns the change. The portal CI also verifies the pinned web artifacts.

## 🗂️ GitHub Repository Topology (Portal, Launcher and standalone studios)

| Local folder | Responsibility | Dedicated GitHub Repo | Sync Mode |
|:---|:---|:---|:---|
| `meCraft/` | Portal, catalog, shared packages | [`methastrategy/meCraft`](https://github.com/methastrategy/meCraft) | Production web host |
| `meCraft-Launcher/` | Windows Launcher and the portal shell | [`methastrategy/meCraft-Launcher`](https://github.com/methastrategy/meCraft-Launcher) | Standalone repository |
| `meDocs/` | App source and builds | [`methastrategy/meDocs`](https://github.com/methastrategy/meDocs) | Standalone repository |
| `meIde/` | App source and builds | [`methastrategy/meIde`](https://github.com/methastrategy/meIde) | Standalone repository |
| `mePdf/` | App source and builds | [`methastrategy/mePdf`](https://github.com/methastrategy/mePdf) | Standalone repository |
| `mePhoto/` | App source and builds | [`methastrategy/mePhoto`](https://github.com/methastrategy/mePhoto) | Standalone repository |
| `meDrop/` | App source and builds | [`methastrategy/meDrop`](https://github.com/methastrategy/meDrop) | Standalone repository |
| `meSheet/` | App source and builds | [`methastrategy/meSheet`](https://github.com/methastrategy/meSheet) | Standalone repository |
| `meDeck/` | App source and builds | [`methastrategy/meDeck`](https://github.com/methastrategy/meDeck) | Standalone repository |
| `meVector/` | App source and builds | [`methastrategy/meVector`](https://github.com/methastrategy/meVector) | Standalone repository |
| `me3D/` | App source and builds | [`methastrategy/me3D`](https://github.com/methastrategy/me3D) | Standalone repository |
| `meAudio/` | App source and builds | [`methastrategy/meAudio`](https://github.com/methastrategy/meAudio) | Standalone repository |
| `meFilm/` | App source and builds | [`methastrategy/meFilm`](https://github.com/methastrategy/meFilm) | Standalone repository |
| `meLight/` | App source and builds | [`methastrategy/meLight`](https://github.com/methastrategy/meLight) | Standalone repository |
| `meMotion/` | App source and builds | [`methastrategy/meMotion`](https://github.com/methastrategy/meMotion) | Standalone repository |
| `meDesign/` | App source and builds | [`methastrategy/meDesign`](https://github.com/methastrategy/meDesign) | Standalone repository |

---

## 📦 Application Suite & Thai Mythology Guardian Guardians (18 Studios)

| Emblem | Application | Guardian Deity & Lore | Description | Technology Stack | Status |
|:---:|:---|:---|:---|:---|:---:|
| <img src="public/branding/mecraft-suite.png" width="36" /> | **🚀 meApp Hub** | **ทศกัณฐ์ (Thotsakan)**<br>Demon King with 10 Heads & 20 Arms | Central Command Hub, window manager, and single-click offline orchestration. | Tauri v2, Rust, Vite, TypeScript | **Stable** (`v1.0.0`) |
| <img src="public/branding/mepdf.png" width="36" /> | **📄 mePDF Studio** | **ท้าวเวสสุวรรณ (Thao Vessuwan)**<br>Guardian of Treasures & Diamond Mace | Complete client-side PDF engineering: Merge, Split, Lossless/Scanned Compression, AES-256, OCR. | PDF.js, pdf-lib, Web Workers | **Stable** (`v1.0.0`) |
| <img src="public/branding/mephoto.png" width="36" /> | **🪄 mePhoto Studio** | **พญานาค (Phraya Naga)**<br>Emerald Serpent with Radiant Gem | CamScanner-grade document lab: 4-point homography deskew, Otsu binarization, Magic Color. | Canvas API, `@mecraft/photo-core` | **Stable** (`v1.0.0`) |
| <img src="public/branding/medrop.png" width="36" /> | **🍩 meDrop Radial HUD** | **ม้านิลมังกร (Ma Nil Mangkon)**<br>Swift Dragon-Horse & Radial Wheel | Zero-Window Radial Drag & Drop File Converter HUD. Instant local RAM conversion on Ctrl+Drag. | Tauri v2, Rust Hook, SVG Donut | **Stable** (`v1.0.0`) |
| <img src="public/branding/medoc.png" width="36" /> | **📝 meDocs Studio** | **พระสุนทรีวาณี (Sunthari Vani)**<br>Goddess of Eloquence & Crystal Lotus | Distraction-free typewriter, live KaTeX LaTeX formula rendering, inline Mermaid diagrams, clean PDF/DOCX export. | marked, KaTeX, Mermaid, pdf-lib | **Stable** (`v1.0.4`) |
| <img src="public/branding/mevector.png" width="36" /> | **📐 meVector Studio** | **พญาครุฑ (Phraya Garuda)**<br>King of Birds with Feather Splines | Precision Bézier vector illustration, sub-pixel node editor, Boolean geometry, SVG/PDF. | Vector Canvas, `@mecraft/studio-shell` | **Ready** (`v1.0.0`) |
| <img src="public/branding/me3d.png" width="36" /> | **🧊 me3D Studio** | **พระวิศวกรรม (Vishvakarman)**<br>Celestial Architect & Builder of Worlds | Spatial polyhedral mesh modeling, real-time physically-based rendering (PBR), HDRI lighting. | Three.js / WebGPU PBR | **Ready** (`v1.0.0`) |
| <img src="public/branding/mefilm.png" width="36" /> | **🎬 meFilm Studio** | **นางกินรี (Kinnari Maiden)**<br>Celestial Creature with Golden Wings | Non-linear video timeline, multi-track sequencing, WebCodecs hardware decode, zero-transcode preview. | WebCodecs, WebGL, Canvas | **Ready** (`v1.0.0`) |
| <img src="public/branding/melight.png" width="36" /> | **✨ meLight Studio** | **นางสุพรรณมัจฉา (Suphannamatcha)**<br>Golden Mermaid with Iridescent Scales | High-bit-depth non-destructive RAW photo grading, 3D LUT grading, HSL curves, parametric exposure. | WebGPU / WebAssembly | **Ready** (`v1.0.0`) |
| <img src="public/branding/memotion.png" width="36" /> | **⚡ meMotion Studio** | **หนุมาน (Hanuman)**<br>White Monkey God of Agile Motion | 120fps motion design, keyframe easing curves, particle kinetic bursts, Lottie & WebM hardware export. | WebGPU, Compositor Engine | **Ready** (`v1.0.0`) |
| <img src="public/branding/medesign.png" width="36" /> | **📐 meDesign Studio** | **ช้างเอราวัณ (Erawan Elephant)**<br>3-Headed Divine Architect Elephant | UI/UX prototyping, design systems, typographic baseline grids, master layout artboards. | Canvas 2D, SVG Engine | **Ready** (`v1.0.0`) |
| <img src="public/branding/meaudio.png" width="36" /> | **🎵 meAudio Studio** | **พระพิราพ (Phra Phirap)**<br>Master Deity of Dramatic Arts & Sound | 32-bit float audio DAW, waveform inspector, spectral de-noise, multi-track podcast mixing. | Web Audio API, AudioWorklets | **Ready** (`v1.0.0`) |
| <img src="public/branding/medeck.png" width="36" /> | **📊 meDeck Studio** | **พระพิฆเนศ (Ganesha)**<br>Lord of Intellect, Wisdom & High-Impact Arts | High-impact interactive presentation and keynote slide studio with PDF/WebDeck export. | Canvas 2D, Slide Layout Engine | **Ready** (`v1.0.0`) |
| <img src="public/branding/mesheet.png" width="36" /> | **📈 meSheet Studio** | **พระแม่โพสพ (Phra Mae Phosop)**<br>Goddess of Abundance & Financial Balance | Reactive financial modeling & high-volume client-side spreadsheet grid with 400+ formulas. | WASM Calc Engine, High-Density Grid | **Ready** (`v1.0.0`) |
| <img src="public/branding/mecad.png" width="36" /> | **📐 meCAD Studio** | **พระพรหม (Phra Phrom)**<br>Four-Faced Divine Creator & Universal Blueprint | 2D engineering CAD drafting, clean-room DXF parsing, snap grid, millimeter precision plotter. | 2D Geometry Engine, WebGL | **Active** (`v1.0.0`) |
| <img src="public/branding/metexture.png" width="36" /> | **🎨 meTexture Studio** | **พาลี (Vali)**<br>Emerald Simian Sovereign with Immeasurable Force | Direct 3D mesh surface painter, texture projection, and real-time UV unwrapping workbench. | WebGL 2.0 / WebGPU Canvas | **Active** (`v1.0.0`) |
| <img src="public/branding/mematerial.png" width="36" /> | **💎 meMaterial Studio** | **สุครีพ (Sugriva)**<br>Solar Simian King of Radiant Light & Refraction | Procedural node-based PBR material synthesis, BRDF microfacet visual shader graph builder. | WebGPU Shader Graph | **Active** (`v1.0.0`) |
| <img src="public/branding/meani.png" width="36" /> | **🏃 meAni Studio** | **องคต (Angada)**<br>Peerless Messenger of Velocity & Sovereign Leap | 2D skeletal animation, inverse kinematics (IK) rigging, timeline curve graph, and sprite sheets. | 2D Rigging Engine, Canvas | **Active** (`v1.0.0`) |
| <img src="public/branding/merea.png" width="36" /> | **⚡ meREA Studio** | **มัยราพณ์ (Maiyarap)**<br>Lord of the Underworld & Occult Decryption | Deep binary reverse engineering, disassembled control-flow graph (CFG), and clean-room synthesis. | REA Byte Engine, Graphviz Web | **Active** (`v1.0.0`) |

---

## 🥊 Competitive Advantage: Why meApp?

| Capability | Adobe Acrobat Pro | CamScanner | Smallpdf / iLovePDF | **meApp Suite** |
|:---|:---:|:---:|:---:|:---:|
| **Data Privacy** | ⚠️ Cloud Upload | ⚠️ Server Processed | ⚠️ Uploads to Remote Cloud | 🛡️ **100% Local / Zero Upload** |
| **Cost Model** | \$19.99–\$29.99/mo | \$5.99–\$9.99/mo | \$12/mo | 💎 **100% Free & Open Source (MIT)** |
| **Daily File Limits** | Unlimited (Paid) | Daily Cap (Free) | 2–3 tasks/day (Free) | ♾️ **Unlimited (Local CPU Bound)** |
| **Offline Execution** | Requires Sync | Mobile Cloud | Requires Internet | ⚡ **Full Offline (Desktop & PWA)** |
| **Smart Compression** | Basic | N/A | Server-Side | 🚀 **Dual-Engine (Lossless + Scanned)** |
| **Cross-Tool ClipBus** | Proprietary Cloud | Proprietary Cloud | None | ⚡ **Universal Instant In-Memory Bus** |
| **Native RAM Footprint**| ~800MB–1.5GB | Mobile Only | Browser Tab | 🪶 **~30MB Desktop (Tauri v2 / Rust)** |

---

## 💻 Building & Packaging

### Quick Start
```bash
# Clone the repository
git clone https://github.com/methastrategy/meCraft.git
cd meCraft

# Install all workspace dependencies
npm install

# Run automated test suites (486+ passing tests across 40 test files)
npm test

# Typecheck across all 19 workspaces (0 errors)
npm run typecheck

```

### Local Development
```bash
# Web development servers
# Run npm run dev in the standalone Launcher repository
npm run dev:pdf        # mePDF Studio (http://localhost:5173)
npm run dev:photo      # mePhoto Studio (http://localhost:5174)
```

### Production Build & Packaging
```bash
# Assemble multi-app web distribution into dist/
npm run build:web

# Generate installer luxury dark bitmaps
npm run generate:bitmaps
```

---

## 📄 License

meApp Suite is open-source software licensed under the **[MIT License](LICENSE)**.
