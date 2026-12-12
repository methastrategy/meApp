/**
 * @file VaultManager.ts
 * meDocs Studio — Local-First Document Storage & Vault Manager
 * 100% In-Device File System & Local Storage Persistence
 */

import {
  parseDocxPackage,
  exportHtmlToDocx,
  type ParsedDocxResult,
  type DocxExportOptions,
} from './DocxEngine.js';
import { sanitizeDocumentHtml } from './HtmlSanitizer.js';
import { DOCX_MIME, downloadFile, isDocumentFile, type WritableFileHandle } from './BrowserFiles.js';
import type { FirstPageParts, PageNumbering } from './PageNumbering.js';

export type NativeSaveResult =
  | { status: 'saved'; path: string }
  | { status: 'cancelled' }
  | { status: 'failed' };

export interface VaultDocument {
  id: string;
  name: string;
  path?: string;
  content: string;
  lastModified: number;
  isDirty: boolean;
  format?: 'markdown' | 'docx' | 'text';
  headerHtml?: string;
  footerHtml?: string;
  firstPage?: FirstPageParts;
  pageNumbering?: PageNumbering | null;
  margin?: 'normal' | 'narrow' | 'wide';
  orientation?: 'portrait' | 'landscape';
}

export interface RecoverySnapshot {
  id: string;
  docId: string;
  name: string;
  content: string;
  timestamp: number;
  reason: 'autosave' | 'pre-import' | 'manual-backup';
}

const STORAGE_KEY_DOCS = 'medocs_vault_documents';
const STORAGE_KEY_ACTIVE = 'medocs_active_doc_id';
const STORAGE_KEY_RECOVERY = 'medocs_recovery_journal_v1';
const LEGACY_STORAGE_KEY_DOCS = 'medoc_vault_documents';
const LEGACY_STORAGE_KEY_ACTIVE = 'medoc_active_doc_id';
const LEGACY_STORAGE_KEY_RECOVERY = 'medoc_recovery_journal_v1';

const STARTER_WELCOME_MD = `---
title: Welcome to meDocs Studio
date: 2026-11-24
tags: [markdown, katex, typewriter, mecraft]
author: meCraft Creative Team
version: 1.0.0
---

# Welcome to meDocs Studio

> **meDocs** is a distraction-free typographic studio engineered for high-density technical authoring, client-side KaTeX equations, Mermaid diagrams, and instant zero-cloud PDF generation.

---

## 1. Mathematical Rigor with KaTeX

Write inline formulas effortlessly: the mass-energy equivalence $E = mc^2$ or the Gaussian normal distribution formula:

$$f(x) = \\frac{1}{\\sigma \\sqrt{2\\pi}} e^{-\\frac{1}{2}\\left(\\frac{x-\\mu}{\\sigma}\\right)^2}$$

Euler's identity binds five fundamental constants:

$$e^{i\\pi} + 1 = 0$$

## 2. Mermaid Diagram Engine

Diagrams render client-side without external dependencies:

\`\`\`mermaid
graph TD
  A[Markdown Source] --> B(AST Parser)
  B --> C{KaTeX & Mermaid}
  C -->|Math Engine| D[Vector Typography]
  C -->|Flowchart Engine| E[SVG Canvas]
  D --> F[Zero-Cloud Client Preview]
  E --> F
\`\`\`

## 3. High-Density Code Highlighting

Clean, readable syntax highlighting for modern software stacks:

\`\`\`typescript
export async function generateDocument(markdown: string): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  // 100% In-Device Memory Execution
  return await doc.save();
}
\`\`\`

## 4. Typographic Tables

| Component | Architecture | Privacy Standard | Status |
| :--- | :--- | :--- | :--- |
| **meDocs Studio** | Pure Client-Side Typewriter | 100% In-Device RAM | **Active Production** |
| **mePDF Studio** | High-Throughput PDF Engine | Zero-Cloud Upload | **Active Production** |
| **mePhoto Studio** | OpenCV Perspective Deskew | Zero External API | **Active Production** |
| **meDrop Utility** | Zero-Window Radial HUD | 100% Local-First | **Active Production** |

---

*Enjoy distraction-free writing in Zen Mode (\`Ctrl+Shift+Z\`)!*
`;

const STARTER_QUANTUM_MD = `---
title: Quantum Mechanics Notes
tags: [physics, quantum, math]
---

# Quantum Mechanics & Linear Algebra

## Schrödinger Equation

The time-dependent Schrödinger equation governs quantum state evolution:

$$i\\hbar \\frac{\\partial}{\\partial t} |\\Psi(t)\\rangle = \\hat{H} |\\Psi(t)\\rangle$$

## Pauli Matrices

In a 2-level quantum spin system, observables correspond to the Pauli matrices:

$$\\sigma_x = \\begin{pmatrix} 0 & 1 \\\\ 1 & 0 \\end{pmatrix}, \\quad \\sigma_y = \\begin{pmatrix} 0 & -i \\\\ i & 0 \\end{pmatrix}, \\quad \\sigma_z = \\begin{pmatrix} 1 & 0 \\\\ 0 & -1 \\end{pmatrix}$$
`;

export const THAI_OFFICIAL_MEMO_MD = `# บันทึกข้อความ

**ส่วนราชการ:** สำนักวิจัยและพัฒนาระบบ กลุ่มงานสถาปัตยกรรมดิจิทัล โทร. ๐-๒๑๒๓-๔๕๖๗
**ที่:** มค ๐๐๑/๒๕๖๙ **วันที่:** ๒๕ พฤศจิกายน ๒๕๖๙
**เรื่อง:** รายงานผลการทดสอบการใช้งานระบบเอกสารดิจิทัลและแบบอักษรสารบรรณ

---

**เรียน:** ผู้อำนวยการสำนักวิจัยและพัฒนาระบบ

**๑. ข้อเท็จจริง**
ตามที่กลุ่มงานสถาปัตยกรรมดิจิทัล ได้รับมอบหมายให้ดำเนินการพัฒนาและทดสอบระบบเอกสารดิจิทัล meDoc Studio เพื่อรองรับมาตรฐานงานสารบรรณภาครัฐและการแสดงผลภาษาไทยที่มีความละเอียดสูง นั้น

**๒. การดำเนินการ**
กลุ่มงานฯ ได้ดำเนินการตรวจสอบระบบเรียบร้อยแล้ว โดยมีผลการทดสอบดังนี้:
๑. ระบบรองรับการแปลงตัวเลขอารบิกเป็นเลขไทย (๐ ๑ ๒ ๓ ๔ ๕ ๖ ๗ ๘ ๙) ได้อย่างสมบูรณ์
๒. ระบบจัดหน้าและกระจายคำแบบ Thai Justified Inter-Character ได้อย่างถูกต้องตามระเบียบงานสารบรรณ
๓. ระบบคำนวณข้อความจำนวนเงินเป็นตัวอักษรภาษาไทย (BAHTTEXT) ได้อย่างแม่นยำ ๑๐๐%

**๓. ข้อเสนอแนะ**
จึงเรียนมาเพื่อโปรดทราบและพิจารณาอนุมัติให้นำระบบดังกล่าวไปใช้เป็นมาตรฐานต่อไป

<br><br>
(ลงชื่อ)....................................................
([ชื่อผู้ลงนาม])
สถาปนิกอาวุโสด้านระบบดิจิทัล
`;

export const THAI_OFFICIAL_LETTER_MD = `<div align="center">

# ครุฑ

</div>

**ที่** มค ๐๑๐๑/ว ๒๕๖๙

**ถึง** ส่วนราชการและหน่วยงานในสังกัด

ด้วย โครงการ meCraft ได้ดำเนินการพัฒนาชุดโปรแกรมสำนักงานระบบความปลอดภัยสูง (Local-First In-Device Memory Execution) เพื่อส่งเสริมการใช้งานซอฟต์แวร์ที่พัฒนาโดยคนไทย และลดการพึ่งพาเทคโนโลยีจากต่างประเทศ

ในการนี้ เพื่อให้การจัดทำเอกสารราชการเป็นไปอย่างมีประสิทธิภาพ ถูกต้องตามระเบียบสำนักนายกรัฐมนตรีว่าด้วยงานสารบรรณ พ.ศ. ๒๕๒๖ และที่แก้ไขเพิ่มเติม ขอให้หน่วยงานของท่านดำเนินการดังต่อไปนี้:
๑. ใช้แบบอักษร TH Sarabun New ขนาด ๑๖ พอยต์ สำหรับเนื้อหาเอกสาร
๒. ใช้การกระจายคำแบบ Thai Inter-Character เพื่อความเรียบร้อยของรูปเล่ม
๓. จัดเก็บข้อมูลภายในเครื่องแบบ ๑๐๐% In-Device RAM Privacy เพื่อความปลอดภัยสูงสุด

จึงเรียนมาเพื่อโปรดทราบและถือปฏิบัติต่อไป

<br><br>
<div align="right">

(ลงชื่อ)....................................................
([ชื่อผู้ลงนาม])
ผู้อำนวยการโครงการ meCraft

</div>
`;

export const THAI_MEETING_MINUTES_MD = `# รายงานการประชุม
## คณะกรรมการพัฒนานวัตกรรมสำนักงานดิจิทัล meCraft
### ครั้งที่ ๑/๒๕๖๙
**วันพุธที่ ๒๕ พฤศจิกายน ๒๕๖๙ เวลา ๐๙.๓๐ น.**
**ณ ห้องประชุมเสมือนจริง meCraft Digital Space**

---

### ผู้มาประชุม
๑. [ชื่อประธาน] — ประธานกรรมการ
๒. คณะที่ปรึกษาด้านสถาปัตยกรรมระบบ — กรรมการ
๓. ผู้แทนฝ่ายทดสอบและประกันคุณภาพ (QA) — กรรมการและเลขานุการ

### เริ่มประชุมเวลา ๐๙.๓๐ น.
ประธานกล่าวเปิดการประชุมและดำเนินการประชุมตามระเบียบวาระดังนี้

**วาระที่ ๑: เรื่องที่ประธานแจ้งให้ที่ประชุมทราบ**
ประธานแจ้งให้ที่ประชุมทราบถึงความสำเร็จในการพัฒนาฟังก์ชันรองรับมาตรฐานภาษาไทย (Thai Typography & Numerals Engine) ในทุกแอปพลิเคชันของ meCraft

**วาระที่ ๒: เรื่องรับรองรายงานการประชุมครั้งที่ผ่านมา**
ที่ประชุมมีมติรับรองรายงานการประชุมครั้งที่ผ่านมาโดยไม่มีการแก้ไข

**วาระที่ ๓: เรื่องสืบเนื่อง**
ความคืบหน้าการพัฒนาโปรแกรมชุดสำนักงานครบทั้ง ๑๕ แอปพลิเคชันและการกระจายคำภาษาไทย

**วาระที่ ๔: เรื่องเพื่อพิจารณา**
การเปิดตัวเวอร์ชันทางการพร้อมตัวติดตั้ง Windows Setup แยกเดี่ยว ๑๕ โปรแกรม

### มติที่ประชุม
เห็นชอบเป็นเอกฉันท์และให้ดำเนินการประชาสัมพันธ์เผยแพร่ต่อไป

### เลิกประชุมเวลา ๑๒.๐๐ น.

<br><br>
(ลงชื่อ).................................................... ผู้จดรายงานการประชุม
(ลงชื่อ).................................................... ผู้ตรวจรายงานการประชุม
`;

export class VaultManager {
  private readonly browserFiles = new Map<string, WritableFileHandle>();

  public getBrowserFile(id: string): WritableFileHandle | undefined {
    return this.browserFiles.get(id);
  }

  public setBrowserFile(id: string, handle: WritableFileHandle): void {
    if (this.documents.some(doc => doc.id === id)) this.browserFiles.set(id, handle);
  }
  private documents: VaultDocument[] = [];
  private activeId: string = '';
  private inMemoryRecoveryJournal: Record<string, RecoverySnapshot> = {};
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRecoveryDocIds = new Set<string>();

  constructor() {
    this.loadFromStorage();
  }

  private getStorage(): Storage | null {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage;
    }
    return null;
  }

  private loadFromStorage(): void {
    const storage = this.getStorage();
    if (!storage) {
      this.initDefaultDocuments();
      return;
    }

    try {
      let journalRaw = storage.getItem(STORAGE_KEY_RECOVERY);
      if (!journalRaw) {
        const legacyJournal = storage.getItem(LEGACY_STORAGE_KEY_RECOVERY);
        if (legacyJournal) {
          journalRaw = legacyJournal;
          storage.setItem(STORAGE_KEY_RECOVERY, legacyJournal);
        }
      }
      if (journalRaw) {
        this.inMemoryRecoveryJournal = JSON.parse(journalRaw) || {};
      }
    } catch {
      this.inMemoryRecoveryJournal = {};
    }

    try {
      let stored = storage.getItem(STORAGE_KEY_DOCS);
      if (!stored) {
        const stage = storage.getItem(`${STORAGE_KEY_DOCS}__stage`);
        if (stage) {
          stored = stage;
          storage.setItem(STORAGE_KEY_DOCS, stage);
        }
      }
      if (!stored) {
        const legacyDocs = storage.getItem(LEGACY_STORAGE_KEY_DOCS) || storage.getItem(`${LEGACY_STORAGE_KEY_DOCS}__stage`);
        if (legacyDocs) {
          stored = legacyDocs;
          storage.setItem(STORAGE_KEY_DOCS, legacyDocs);
        }
      }
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.documents = parsed;
          const savedActive = storage.getItem(STORAGE_KEY_ACTIVE) || storage.getItem(LEGACY_STORAGE_KEY_ACTIVE);
          this.activeId = savedActive && this.documents.some(d => d.id === savedActive)
            ? savedActive
            : this.documents[0].id;
          return;
        }
      }
    } catch {
      // Fallback on parse failure
    }

    this.initDefaultDocuments();
  }

  private initDefaultDocuments(): void {
    const draft: VaultDocument = {
      id: 'doc-draft',
      name: 'Untitled.md',
      content: '# Untitled\n',
      lastModified: Date.now(),
      isDirty: false,
    };
    const welcomeDoc: VaultDocument = {
      id: 'doc-welcome',
      name: 'Welcome to meDocs.md',
      content: STARTER_WELCOME_MD,
      lastModified: Date.now(),
      isDirty: false,
    };

    const quantumDoc: VaultDocument = {
      id: 'doc-quantum',
      name: 'Quantum Notes.md',
      content: STARTER_QUANTUM_MD,
      lastModified: Date.now(),
      isDirty: false,
    };

    this.documents = [draft, welcomeDoc, quantumDoc];
    this.activeId = draft.id;
    this.persist();
  }

  public persist(): void {
    const storage = this.getStorage();
    if (!storage) return;
    try {
      const payload = JSON.stringify(this.documents);
      const stageKey = `${STORAGE_KEY_DOCS}__stage`;
      // 1. Write to stage
      storage.setItem(stageKey, payload);
      // 2. Verify stage integrity
      const readBack = storage.getItem(stageKey);
      if (readBack === payload) {
        // 3. Commit main atomically
        storage.setItem(STORAGE_KEY_DOCS, payload);
        storage.setItem(STORAGE_KEY_ACTIVE, this.activeId);
        // 4. Prune stage
        storage.removeItem(stageKey);
      }
    } catch {
      // Storage quota or disabled
    }
  }

  public persistDebounced(delayMs: number = 400): void {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushPendingRecoverySnapshots();
      this.persist();
    }, delayMs);
  }

  public flushPersist(): void {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.flushPendingRecoverySnapshots();
    this.persist();
  }

  private flushPendingRecoverySnapshots(): void {
    if (this.pendingRecoveryDocIds.size === 0) return;
    const storage = this.getStorage();
    if (storage) {
      try {
        const journalRaw = storage.getItem(STORAGE_KEY_RECOVERY);
        const journal: Record<string, RecoverySnapshot> = journalRaw ? JSON.parse(journalRaw) : {};
        for (const docId of this.pendingRecoveryDocIds) {
          const snap = this.inMemoryRecoveryJournal[docId];
          if (snap) {
            journal[docId] = snap;
          }
        }
        storage.setItem(STORAGE_KEY_RECOVERY, JSON.stringify(journal));
      } catch {
        // Quota or storage disabled
      }
    }
    this.pendingRecoveryDocIds.clear();
  }

  private buildRecoverySnapshot(
    docId: string,
    content: string,
    reason: 'autosave' | 'pre-import' | 'manual-backup' = 'autosave'
  ): RecoverySnapshot {
    const doc = this.documents.find(d => d.id === docId);
    return {
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      docId,
      name: doc?.name || 'Untitled.md',
      content,
      timestamp: Date.now(),
      reason,
    };
  }

  public saveRecoverySnapshot(docId: string, content: string, reason: 'autosave' | 'pre-import' | 'manual-backup' = 'autosave'): void {
    const snapshot = this.buildRecoverySnapshot(docId, content, reason);
    this.inMemoryRecoveryJournal[docId] = snapshot;
    this.pendingRecoveryDocIds.delete(docId);

    const storage = this.getStorage();
    if (storage) {
      try {
        const journalRaw = storage.getItem(STORAGE_KEY_RECOVERY);
        const journal: Record<string, RecoverySnapshot> = journalRaw ? JSON.parse(journalRaw) : {};
        journal[docId] = snapshot;
        storage.setItem(STORAGE_KEY_RECOVERY, JSON.stringify(journal));
      } catch {
        // Quota or storage disabled
      }
    }
  }

  public getRecoverySnapshot(docId: string): RecoverySnapshot | null {
    if (this.inMemoryRecoveryJournal[docId]) {
      return this.inMemoryRecoveryJournal[docId];
    }
    const storage = this.getStorage();
    if (storage) {
      for (const storageKey of [STORAGE_KEY_RECOVERY, LEGACY_STORAGE_KEY_RECOVERY]) {
        try {
          const journalRaw = storage.getItem(storageKey);
          if (!journalRaw) continue;
          const journal: Record<string, RecoverySnapshot> = JSON.parse(journalRaw);
          if (journal[docId]) return journal[docId];
        } catch {
          // Continue to fallback key
        }
      }
    }
    return null;
  }

  public getAllRecoverySnapshots(): RecoverySnapshot[] {
    const snapshotsMap: Record<string, RecoverySnapshot> = {};

    const storage = this.getStorage();
    if (storage) {
      for (const storageKey of [LEGACY_STORAGE_KEY_RECOVERY, STORAGE_KEY_RECOVERY]) {
        try {
          const journalRaw = storage.getItem(storageKey);
          if (journalRaw) {
            const storedSnapshots: Record<string, RecoverySnapshot> = JSON.parse(journalRaw);
            for (const [key, snap] of Object.entries(storedSnapshots)) {
              snapshotsMap[key] = snap;
            }
          }
        } catch {
          // Quota or parse issue
        }
      }
    }

    for (const [key, snap] of Object.entries(this.inMemoryRecoveryJournal)) {
      snapshotsMap[key] = snap;
    }

    return Object.values(snapshotsMap).sort((a, b) => b.timestamp - a.timestamp);
  }

  public clearRecoverySnapshot(docId: string): void {
    delete this.inMemoryRecoveryJournal[docId];
    this.pendingRecoveryDocIds.delete(docId);
    const storage = this.getStorage();
    if (storage) {
      try {
        const journalRaw = storage.getItem(STORAGE_KEY_RECOVERY);
        if (!journalRaw) return;
        const journal: Record<string, RecoverySnapshot> = JSON.parse(journalRaw);
        delete journal[docId];
        storage.setItem(STORAGE_KEY_RECOVERY, JSON.stringify(journal));
      } catch {}
    }
  }

  public restoreFromRecovery(docId: string): boolean {
    const snapshot = this.getRecoverySnapshot(docId);
    if (!snapshot) return false;
    let doc = this.documents.find(d => d.id === docId);
    if (!doc) {
      doc = {
        id: docId,
        name: snapshot.name || 'Restored.md',
        content: snapshot.content,
        lastModified: snapshot.timestamp,
        isDirty: false,
      };
      this.documents.push(doc);
    } else {
      doc.content = snapshot.content;
      doc.lastModified = snapshot.timestamp;
      doc.isDirty = false;
    }
    this.activeId = doc.id;
    this.clearRecoverySnapshot(docId);
    this.flushPersist();
    return true;
  }

  public getRecentDocuments(limit: number = 10): VaultDocument[] {
    return [...this.documents]
      .sort((a, b) => b.lastModified - a.lastModified)
      .slice(0, limit);
  }

  public backupDocument(id: string): VaultDocument | null {
    const doc = this.documents.find(d => d.id === id);
    if (!doc) return null;
    const extension = doc.format === 'docx' ? 'docx' : doc.format === 'text' ? 'txt' : 'md';
    const base = doc.name.replace(/\.(docx|md|markdown|txt)$/i, '');
    const backupDoc: VaultDocument = {
      id: `doc-bak-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${base}.bak.${extension}`,
      content: doc.content,
      format: doc.format,
      headerHtml: doc.headerHtml,
      footerHtml: doc.footerHtml,
      firstPage: doc.firstPage && { ...doc.firstPage },
      pageNumbering: doc.pageNumbering && { ...doc.pageNumbering },
      margin: doc.margin,
      orientation: doc.orientation,
      lastModified: Date.now(),
      isDirty: false,
    };
    this.documents.push(backupDoc);
    this.saveRecoverySnapshot(id, doc.content, 'manual-backup');
    this.flushPersist();
    return backupDoc;
  }

  public getDocuments(): VaultDocument[] {
    return [...this.documents];
  }

  public getActiveDocument(): VaultDocument {
    const active = this.documents.find(d => d.id === this.activeId);
    if (active) return active;
    if (this.documents.length > 0) {
      this.activeId = this.documents[0].id;
      return this.documents[0];
    }
    return this.createDocument('Untitled.md', '# Untitled\n\nStart writing...');
  }

  public selectDocument(id: string): VaultDocument | null {
    const doc = this.documents.find(d => d.id === id);
    if (doc) {
      this.activeId = id;
      this.flushPersist();
      return doc;
    }
    return null;
  }

  public createDocument(name: string = 'Untitled.md', content: string = '# Untitled\n\n'): VaultDocument {
    const cleanName = isDocumentFile(name) ? name : `${name}.md`;
    const extension = cleanName.split('.').at(-1)?.toLowerCase();
    const format = extension === 'docx' ? 'docx' : extension === 'txt' ? 'text' : 'markdown';
    const newDoc: VaultDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      content,
      lastModified: Date.now(),
      isDirty: false,
      format,
    };
    this.documents.unshift(newDoc);
    this.activeId = newDoc.id;
    this.flushPersist();
    return newDoc;
  }

  public createDocumentFromTemplate(type: 'memo' | 'letter' | 'meeting'): VaultDocument {
    if (type === 'memo') {
      return this.createDocument('บันทึกข้อความ.md', THAI_OFFICIAL_MEMO_MD);
    } else if (type === 'letter') {
      return this.createDocument('หนังสือภายนอก.md', THAI_OFFICIAL_LETTER_MD);
    } else {
      return this.createDocument('รายงานการประชุม.md', THAI_MEETING_MINUTES_MD);
    }
  }

  public updateDocumentContent(id: string, content: string): void {
    const doc = this.documents.find(d => d.id === id);
    if (doc) {
      doc.content = content;
      doc.lastModified = Date.now();
      doc.isDirty = true;
      this.inMemoryRecoveryJournal[id] = this.buildRecoverySnapshot(id, content, 'autosave');
      this.pendingRecoveryDocIds.add(id);
      this.persistDebounced();
    }
  }

  public updateDocumentLayout(
    id: string,
    layout: { margin?: 'normal' | 'narrow' | 'wide'; orientation?: 'portrait' | 'landscape' }
  ): void {
    const doc = this.documents.find(d => d.id === id);
    if (!doc) return;
    if (layout.margin !== undefined) doc.margin = layout.margin;
    if (layout.orientation !== undefined) doc.orientation = layout.orientation;
    doc.lastModified = Date.now();
    this.flushPersist();
  }

  public updateDocumentHeaderFooter(id: string, headerHtml: string, footerHtml: string): void {
    const doc = this.documents.find(d => d.id === id);
    if (!doc) return;
    doc.headerHtml = headerHtml;
    doc.footerHtml = footerHtml;
    doc.lastModified = Date.now();
    doc.isDirty = true;
    this.flushPersist();
  }

  public updateDocumentPageNumbering(id: string, settings: PageNumbering | null): void {
    const doc = this.documents.find(entry => entry.id === id);
    if (!doc || doc.pageNumbering === settings) return;
    if (settings && doc.pageNumbering?.start === settings.start && doc.pageNumbering.hideCover === settings.hideCover) return;
    doc.pageNumbering = settings ? { ...settings } : null;
    doc.lastModified = Date.now();
    doc.isDirty = true;
    this.flushPersist();
  }

  public markSaved(id: string): void {
    const doc = this.documents.find(d => d.id === id);
    if (doc) {
      doc.isDirty = false;
      this.clearRecoverySnapshot(id);
      this.flushPersist();
    }
  }

  public renameDocument(id: string, newName: string): void {
    const doc = this.documents.find(d => d.id === id);
    if (doc) {
      if (isDocumentFile(newName)) {
        doc.name = newName;
      } else {
        const ext = doc.format === 'docx' ? '.docx' : doc.format === 'text' ? '.txt' : '.md';
        doc.name = `${newName}${ext}`;
      }
      doc.lastModified = Date.now();
      this.flushPersist();
    }
  }

  public deleteDocument(id: string): boolean {
    const idx = this.documents.findIndex(d => d.id === id);
    if (idx === -1) return false;

    this.clearRecoverySnapshot(id);
    this.browserFiles.delete(id);
    this.documents.splice(idx, 1);
    if (this.activeId === id) {
      this.activeId = this.documents.length > 0 ? this.documents[0].id : '';
    }
    this.flushPersist();
    return true;
  }

  public async importFile(file: File, handle?: WritableFileHandle): Promise<VaultDocument> {
    const lowerName = file.name.toLowerCase();
    const isDocx = lowerName.endsWith('.docx');
    let content: string;
    let parsedPkg: ParsedDocxResult | null = null;

    if (isDocx) {
      const buffer = await file.arrayBuffer();
      parsedPkg = await parseDocxPackage(buffer);
      content = sanitizeDocumentHtml(parsedPkg.html);
    } else {
      const rawText = await file.text();
      content = !lowerName.endsWith('.txt') && rawText.trimStart().startsWith('<')
        ? sanitizeDocumentHtml(rawText)
        : rawText;
    }

    const current = this.getActiveDocument();
    if (current && current.isDirty) {
      this.saveRecoverySnapshot(current.id, current.content, 'pre-import');
    }
    const doc = this.createDocument(file.name, content);
    if (handle) this.setBrowserFile(doc.id, handle);
    if (parsedPkg) {
      if (parsedPkg.margin) doc.margin = parsedPkg.margin;
      if (parsedPkg.orientation) doc.orientation = parsedPkg.orientation;
      if (parsedPkg.headerHtml !== undefined) doc.headerHtml = sanitizeDocumentHtml(parsedPkg.headerHtml);
      if (parsedPkg.footerHtml !== undefined) doc.footerHtml = sanitizeDocumentHtml(parsedPkg.footerHtml);
      doc.firstPage = parsedPkg.firstPage;
      doc.pageNumbering = parsedPkg.pageNumbering;
    }
    this.flushPersist();
    return doc;
  }

  public async exportDocxFile(
    doc: VaultDocument,
    customHtml?: string,
    options?: {
      margin?: 'normal' | 'narrow' | 'wide';
      orientation?: 'portrait' | 'landscape';
      headerHtml?: string;
      footerHtml?: string;
    }
  ): Promise<Uint8Array | null> {
    const htmlToExport = customHtml !== undefined ? customHtml : doc.content;
    const title = doc.name.replace(/\.[^.]+$/, '');
    const exportOptions = {
      title,
      margin: options?.margin ?? doc.margin,
      orientation: options?.orientation ?? doc.orientation,
      headerHtml: options?.headerHtml ?? doc.headerHtml,
      footerHtml: options?.footerHtml ?? doc.footerHtml,
      firstPage: doc.firstPage,
      pageNumbering: doc.pageNumbering,
    } satisfies DocxExportOptions;
    const bytes = await exportHtmlToDocx(htmlToExport, exportOptions);

    if (typeof window !== 'undefined' && window.document) {
      downloadFile(`${title}.docx`, new Blob([new Uint8Array(bytes)], { type: DOCX_MIME }));
    }

    return bytes;
  }

  public async saveToNativeDisk(fileName: string, data: Uint8Array | string, existingPath?: string): Promise<NativeSaveResult> {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const { writeFile } = await import('@tauri-apps/plugin-fs');
      const ext = fileName.match(/\.(docx|md|markdown|txt|pdf)$/i)?.[1].toLowerCase() ?? 'md';
      const label = ext === 'pdf' ? 'PDF' : ext === 'docx' ? 'Word' : ext === 'txt' ? 'Plain text' : 'Markdown';
      const filePath = existingPath ?? await save({
        defaultPath: fileName,
        filters: [
          { name: `${label} (*.${ext})`, extensions: [ext] },
          { name: 'All Files (*.*)', extensions: ['*'] },
        ],
      });
      if (filePath) {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        await writeFile(filePath, bytes);
        return { status: 'saved', path: filePath };
      }
    } catch {
      return { status: 'failed' };
    }
    return { status: 'cancelled' };
  }

  public exportMarkdownFile(doc: VaultDocument): void {
    if (typeof window === 'undefined' || !window.document) return;
    const name = /\.(md|markdown)$/i.test(doc.name) ? doc.name : `${doc.name.replace(/\.[^.]+$/, '')}.md`;
    downloadFile(name, new Blob([doc.content], { type: 'text/markdown;charset=utf-8' }));
  }
}
