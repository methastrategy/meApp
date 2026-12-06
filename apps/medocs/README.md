<p align="center">
  <img src="./.github/assets/banner.webp" alt="meDocs Banner" width="100%" />
</p>
<div align="center">
  <img src="./.github/assets/icon.png" alt="meDocs Icon" width="84" height="84" />
  <h1>meDocs</h1>
  <p><strong>Full WYSIWYG A4 Word (.docx), Thai Typography & KaTeX Document Studio</strong></p>
  <p>สตูดิโอเอกสารกระดาษ A4 เสมือนจริง รองรับไฟล์ Word (.docx) ภาษาไทยสารบรรณ และสมการ KaTeX</p>
  <p>
    [![Status](https://img.shields.io/badge/Status-Active%20v1.0.5-10b981?style=for-the-badge)](https://medocument.vercel.app/)
    <a href="https://medocument.vercel.app/"><img src="https://img.shields.io/badge/Web%20Studio-Open%20App-6366f1?style=for-the-badge&logo=vercel&logoColor=white" alt="Web Studio" /></a>
    <a href="https://github.com/methastrategy/meCraft"><img src="https://img.shields.io/badge/Monorepo-methastrategy%2FmeCraft-0f172a?style=for-the-badge&logo=github" alt="Monorepo" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-eab308?style=for-the-badge" alt="MIT License" /></a>
  </p>
</div>

> **Active Production Studio:** Available on Web ([https://medocument.vercel.app/](https://medocument.vercel.app/)) and Windows (`medoc.exe` via [meCraft Releases](https://github.com/methastrategy/meCraft/releases)).

---

## 📌 Overview

Word-class WYSIWYG A4 page editing on Web and Windows Desktop with pure client-side OpenXML (.docx) import/export, accurate Thai word breaking, KaTeX math, tables, and 100% in-device RAM privacy.

แก้ไขเอกสารบนหน้ากระดาษ A4 เสมือนจริงทั้งบนเว็บและเดสก์ท็อป เปิด/บันทึกไฟล์ Word (.docx) ครบทั้งตาราง รูปภาพ รายการ และหัวท้ายกระดาษ ตัดคำภาษาไทยแม่นยำ พร้อมสมการ KaTeX ในเครื่อง 100%

### ✨ Capabilities

| English | ภาษาไทย |
| :--- | :--- |
| WYSIWYG A4 Paper Canvas with Word-Style Ruler, Margins & Portrait/Landscape | กระดาษ A4 เสมือนจริงพร้อมไม้บรรทัด ระยะขอบ และการจัดวางแนวตั้ง/แนวนอน |
| Pure Client-Side OpenXML (.docx) Import/Export (Tables, Images, Lists, Headers/Footers) | เปิดและส่งออกไฟล์ Word (.docx) ครบทั้งตาราง รูปภาพ รายการ และหัวท้ายกระดาษในเครื่อง |
| Thai Official Typography (TH Sarabun New 16pt, Intl.Segmenter Word Break & Thai Numerals) | มาตรฐานงานสารบรรณไทย TH Sarabun New 16pt ตัดคำภาษาไทยอัตโนมัติ และสลับเลขไทย |
| Interactive KaTeX Math, Contextual Floating Toolbars & Markdown Split Mode | แทรกแก้ไขสมการ KaTeX แถบเครื่องมือลอยอัจฉริยะ และโหมดแยกโค้ด Markdown |
| Dual Desktop & Standalone Web Studio Architecture (100% In-Device RAM Privacy) | รองรับทั้งแอป Windows Desktop และ Standalone Web Studio (100% In-Device RAM Privacy) |

- **Supported Formats:** `MD` · `MARKDOWN` · `PDF` · `DOCX` · `TXT`
- **Privacy Standard:** 100% In-Device RAM Execution — zero cloud uploads, zero telemetry.
- **Repository Mirror:** [`methastrategy/meDocs`](https://github.com/methastrategy/meDocs) (synced from [`methastrategy/meCraft`](https://github.com/methastrategy/meCraft/tree/main/apps/medocs))

---

## 🛠️ Build & Development

This studio shares workspace packages (`@mecraft/core-bridge`, `@mecraft/ui-tokens`, `@mecraft/studio-shell`) from the main **meCraft** monorepo. To install dependencies and run locally, clone the monorepo:

```bash
git clone https://github.com/methastrategy/meCraft.git
cd meCraft
npm install

# Run Web Dev Server
npm run dev --workspace=@mecraft/medocs

# Typecheck
npm run typecheck --workspace=@mecraft/medocs
```

---

## 📄 License

Licensed under the **[MIT License](LICENSE)** — Copyright (c) 2026 Metha / methastrategy.
