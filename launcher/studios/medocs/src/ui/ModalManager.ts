/**
 * @file ModalManager.ts
 * Manages Start Hub, Safe Import, Recovery Journal, Table Picker, Image (Offline FileReader + URL),
 * KaTeX Live Preview Modal, focus trap / Escape handling, and non-blocking Toast notifications.
 */

import katex from 'katex';
import { escapeHtml } from '../engines/MarkdownEngine.js';
import { icon } from './Icons.js';

export type ToastType = 'info' | 'success' | 'warning';

const MATH_CHIPS: Array<{ label: string; latex: string }> = [
  { label: 'เศษส่วน', latex: '\\frac{a}{b}' },
  { label: 'ยกกำลัง', latex: 'x^{2}' },
  { label: 'รากที่สอง', latex: '\\sqrt{x}' },
  { label: 'ซัมเมชัน', latex: '\\sum_{i=1}^{n} x_i' },
  { label: 'อินทิกรัล', latex: '\\int_{a}^{b} f(x)\\,dx' },
  { label: 'ลิมิต', latex: '\\lim_{x \\to \\infty} f(x)' },
  { label: 'เมทริกซ์', latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
  { label: 'α', latex: '\\alpha' },
  { label: 'β', latex: '\\beta' },
  { label: 'θ', latex: '\\theta' },
  { label: 'π', latex: '\\pi' },
  { label: '≤', latex: '\\le' },
  { label: '≥', latex: '\\ge' },
  { label: '≠', latex: '\\neq' },
  { label: '∞', latex: '\\infty' },
];

function renderTableGridCells(): string {
  const cells: string[] = [];
  for (let r = 1; r <= 8; r++) {
    for (let c = 1; c <= 8; c++) {
      const selected = r <= 3 && c <= 3 ? 'selected' : '';
      cells.push(
        `<button type="button" class="medoc-table-grid-cell ${selected}" data-row="${r}" data-col="${c}" aria-label="${r} แถว ${c} คอลัมน์"></button>`
      );
    }
  }
  return cells.join('');
}

export function renderModalsHtml(): string {
  return `
    <!-- Start Hub Modal -->
    <div class="medoc-modal-backdrop" id="start-hub-modal" hidden>
      <div class="medoc-modal-card" role="dialog" aria-modal="true" aria-labelledby="start-hub-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="start-hub-title">เริ่มต้นใช้งาน meDocs</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-hub">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <p style="margin: 0 0 14px; font-size: 13px; color: var(--medoc-text-muted);">เลือกรูปแบบเอกสารที่ต้องการสร้าง หรือเปิดไฟล์เดิม (.docx, .md) จากเครื่องของคุณ:</p>
          <div class="medoc-hub-grid">
            <button type="button" class="medoc-hub-tile" id="hub-tile-blank">
              <div class="medoc-hub-tile-icon">${icon('new-doc', 20)}</div>
              <div>
                <div class="medoc-hub-tile-name">เอกสารเปล่า</div>
                <div class="medoc-hub-tile-desc">เริ่มพิมพ์หน้ากระดาษ A4 สารบรรณ</div>
              </div>
            </button>
            <button type="button" class="medoc-hub-tile" id="hub-tile-open">
              <div class="medoc-hub-tile-icon">${icon('open', 20)}</div>
              <div>
                <div class="medoc-hub-tile-name">เปิดไฟล์ (DOCX/MD)</div>
                <div class="medoc-hub-tile-desc">ประมวลผลในเครื่อง 100% ไม่อัปโหลด</div>
              </div>
            </button>
            <button type="button" class="medoc-hub-tile" id="hub-tile-memo">
              <div class="medoc-hub-tile-icon">${icon('template-memo', 20)}</div>
              <div class="medoc-hub-tile-name">บันทึกข้อความ</div>
              <div class="medoc-hub-tile-desc">แบบฟอร์มส่วนราชการมาตรฐาน</div>
            </button>
            <button type="button" class="medoc-hub-tile" id="hub-tile-letter">
              <div class="medoc-hub-tile-icon">${icon('template-letter', 20)}</div>
              <div class="medoc-hub-tile-name">หนังสือภายนอก</div>
              <div class="medoc-hub-tile-desc">หนังสือราชการถึงหน่วยงานภายนอก</div>
            </button>
            <button type="button" class="medoc-hub-tile" id="hub-tile-meeting">
              <div class="medoc-hub-tile-icon">${icon('template-meeting', 20)}</div>
              <div class="medoc-hub-tile-name">รายงานการประชุม</div>
              <div class="medoc-hub-tile-desc">โครงสร้างวาระและมติที่ประชุม</div>
            </button>
          </div>

          <button type="button" class="medoc-btn" id="hub-recovery" hidden>${icon('history', 16)}<span>ตรวจฉบับกู้คืน</span></button>
          <h3 class="medoc-hub-heading">เอกสารล่าสุด</h3>
          <div class="medoc-recents-list" id="hub-recents-list"></div>
        </div>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-hub-cancel">ปิดหน้าต่าง</button>
        </div>
      </div>
    </div>

    <!-- Safe Import Modal -->
    <div class="medoc-modal-backdrop" id="safe-import-modal" hidden>
      <div class="medoc-modal-card" role="dialog" aria-modal="true" aria-labelledby="safe-import-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="safe-import-title">ตรวจเอกสารก่อนนำเข้า</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-import">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <div style="font-size: 13px; line-height: 1.6;">
            <div><strong>ชื่อไฟล์:</strong> <span id="import-file-name">-</span></div>
            <div><strong>ขนาด:</strong> <span id="import-file-size">-</span></div>
          </div>
          <p style="margin: 12px 0 4px; font-size: 12px; font-weight: 600; color: var(--medoc-text-sub);">ตัวอย่างเนื้อหาเอกสาร (Preview Snippet):</p>
          <div class="medoc-preview-box" id="import-file-preview"></div>
          <label style="display: flex; align-items: center; gap: 8px; font-size: 13px; margin-top: 14px; cursor: pointer;">
            <input type="checkbox" id="chk-import-backup" checked />
            <span>สำรองเอกสารที่เปิดอยู่ก่อนทำการนำเข้า (Safe Document Backup)</span>
          </label>
        </div>
        <p id="import-format-warning" class="medoc-import-warning" hidden>meDocs รองรับ DOCX บางส่วน การบันทึกครั้งแรกจะสร้างสำเนา โปรดตรวจรูป ตาราง และการจัดหน้าก่อนส่งงาน</p>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-import-cancel">ยกเลิก</button>
          <button type="button" class="medoc-btn medoc-btn-primary" id="btn-import-confirm">ยืนยันนำเข้าเอกสาร</button>
        </div>
      </div>
    </div>

    <!-- Recovery Journal Modal -->
    <div class="medoc-modal-backdrop" id="recovery-journal-modal" hidden>
      <div class="medoc-modal-card" role="dialog" aria-modal="true" aria-labelledby="recovery-journal-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="recovery-journal-title">กู้คืนเอกสาร</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-recovery">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <p style="font-size: 13px; color: var(--medoc-text-muted); margin: 0 0 12px;">
            ระบบบันทึกจุดสำรองอัตโนมัติ (Autosave Snapshots) และสำรองก่อนการนำเข้าข้อมูล คุณสามารถเลือกกู้คืนเอกสารที่ต้องการได้:
          </p>
          <div id="recovery-journal-list" style="display: flex; flex-direction: column; gap: 8px; max-height: 280px; overflow-y: auto;"></div>
        </div>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-recovery-close">ปิด</button>
        </div>
      </div>
    </div>

    <div class="medoc-modal-backdrop" id="page-numbering-modal" hidden>
      <div class="medoc-modal-card medoc-modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="page-numbering-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="page-numbering-title">เลขหน้า DOCX</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-page-numbering">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <div class="medoc-field-row">
            <label><input type="checkbox" id="page-numbering-enabled" /> แสดงเลขหน้าในไฟล์ DOCX</label>
          </div>
          <div class="medoc-field-row">
            <label><input type="checkbox" id="page-numbering-hide-cover" /> ซ่อนเลขที่หน้าแรก (หน้าปก)</label>
          </div>
          <div class="medoc-field-row">
            <label for="page-numbering-start">เลขเริ่มต้นของหน้าที่แสดงเลข</label>
            <input type="number" class="medoc-input" id="page-numbering-start" min="1" step="1" value="1" aria-describedby="page-numbering-help" />
          </div>
          <p id="page-numbering-help">ถ้าซ่อนเลขหน้าปก เลขของหน้าเนื้อหาหน้าแรกจะใช้ค่าที่ตั้งไว้</p>
          <p id="page-numbering-error" role="alert" hidden></p>
        </div>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-cancel-page-numbering">ยกเลิก</button>
          <button type="button" class="medoc-btn medoc-btn-primary" id="btn-apply-page-numbering">ใช้การตั้งค่า</button>
        </div>
      </div>
    </div>

    <!-- Table Insert Modal -->
    <div class="medoc-modal-backdrop" id="table-insert-modal" hidden>
      <div class="medoc-modal-card medoc-modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="table-insert-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="table-insert-title">แทรกตาราง</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-table">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <div id="table-grid-label" style="text-align: center; font-size: 13px; font-weight: 600; color: var(--medoc-accent);">3 × 3 ตาราง</div>
          <div class="medoc-table-grid-picker" id="table-grid-picker">
            ${renderTableGridCells()}
          </div>
          <div class="medoc-field-row">
            <label style="flex: 1; font-size: 12.5px;">
              จำนวนแถว
              <input type="number" id="input-table-rows" class="medoc-input" min="1" max="20" value="3" />
            </label>
            <label style="flex: 1; font-size: 12.5px;">
              จำนวนคอลัมน์
              <input type="number" id="input-table-cols" class="medoc-input" min="1" max="12" value="3" />
            </label>
          </div>
        </div>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-table-cancel">ยกเลิก</button>
          <button type="button" class="medoc-btn medoc-btn-primary" id="btn-table-confirm">แทรกตาราง</button>
        </div>
      </div>
    </div>

    <!-- Image Insert Modal -->
    <div class="medoc-modal-backdrop" id="image-insert-modal" hidden>
      <div class="medoc-modal-card medoc-modal-card--sm" role="dialog" aria-modal="true" aria-labelledby="image-insert-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="image-insert-title">แทรกรูปภาพ</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-image">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <div class="medoc-image-tabs">
            <button type="button" class="medoc-btn medoc-btn-sm medoc-btn-primary" id="btn-img-tab-local">ไฟล์ในเครื่อง (Offline)</button>
            <button type="button" class="medoc-btn medoc-btn-sm" id="btn-img-tab-url">ลิงก์รูปภาพ (URL)</button>
          </div>
          <div id="img-panel-local">
            <input type="file" id="input-image-file" class="medoc-input" accept="image/*" />
          </div>
          <div id="img-panel-url" hidden>
            <input type="url" id="input-image-url" class="medoc-input" placeholder="https://example.com/image.png" />
          </div>
          <div class="medoc-field-row">
            <input type="text" id="input-image-alt" class="medoc-input" placeholder="คำอธิบายรูปภาพ (Alt text)" />
          </div>
          <div class="medoc-image-preview" id="image-modal-preview">
            <span style="font-size: 12px; color: var(--medoc-text-sub);">ตัวอย่างรูปภาพจะแสดงที่นี่</span>
          </div>
        </div>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-image-cancel">ยกเลิก</button>
          <button type="button" class="medoc-btn medoc-btn-primary" id="btn-image-confirm">แทรกรูปภาพ</button>
        </div>
      </div>
    </div>

    <!-- KaTeX Math Modal -->
    <div class="medoc-modal-backdrop" id="math-insert-modal" hidden>
      <div class="medoc-modal-card" role="dialog" aria-modal="true" aria-labelledby="math-insert-title">
        <div class="medoc-modal-header">
          <h2 class="medoc-modal-title" id="math-insert-title">สมการคณิตศาสตร์ KaTeX</h2>
          <button type="button" class="medoc-modal-close" aria-label="ปิดหน้าต่าง" id="btn-close-math">${icon('close', 18)}</button>
        </div>
        <div class="medoc-modal-body">
          <div class="medoc-math-chips" id="math-quick-chips">
            ${MATH_CHIPS.map(
              c => `<button type="button" class="medoc-math-chip" data-latex="${escapeHtml(c.latex)}">${escapeHtml(c.label)}</button>`
            ).join('')}
          </div>
          <textarea id="input-math-latex" class="medoc-math-textarea" placeholder="พิมพ์สูตร LaTeX เช่น E = mc^2 หรือ \\frac{a}{b}" spellcheck="false"></textarea>
          <div class="medoc-math-preview" id="math-modal-preview"></div>
        </div>
        <div class="medoc-modal-footer">
          <button type="button" class="medoc-btn" id="btn-math-cancel">ยกเลิก</button>
          <button type="button" class="medoc-btn medoc-btn-primary" id="btn-math-confirm">ยืนยันสมการ</button>
        </div>
      </div>
    </div>

    <!-- Non-blocking Toast Container -->
    <div class="medoc-toast-stack" id="medoc-toast-stack" aria-live="polite" aria-atomic="true"></div>
  `;
}

export class ModalManager {
  private container: HTMLElement;
  private dialogTrigger: HTMLElement | null = null;
  private modalIds = [
    'start-hub-modal',
    'safe-import-modal',
    'recovery-journal-modal',
    'page-numbering-modal',
    'table-insert-modal',
    'image-insert-modal',
    'math-insert-modal',
  ];

  private tableCallback: ((rows: number, cols: number) => void) | null = null;
  private imageCallback: ((src: string, alt: string) => void) | null = null;
  private imageSelectedSrc = '';
  private mathCallback: ((latex: string, renderedHtml: string) => void) | null = null;
  private toastTimers: Set<ReturnType<typeof setTimeout>> = new Set();

  constructor(container: HTMLElement) {
    this.container = container;
    this.normalizeInitialHiddenState();
    this.bindInternalModals();
  }

  private normalizeInitialHiddenState(): void {
    for (const id of this.modalIds) {
      const el = this.getModal(id);
      if (el && el.hidden === undefined) {
        el.hidden = el.hasAttribute?.('hidden') ?? true;
      }
    }
    const imgUrlPanel = this.container.querySelector?.('#img-panel-url') as HTMLElement | null;
    if (imgUrlPanel && imgUrlPanel.hidden === undefined) {
      imgUrlPanel.hidden = true;
    }
    const hubRecovery = this.container.querySelector?.('#hub-recovery') as HTMLElement | null;
    if (hubRecovery && hubRecovery.hidden === undefined) {
      hubRecovery.hidden = true;
    }
    const importWarning = this.container.querySelector?.('#import-format-warning') as HTMLElement | null;
    if (importWarning && importWarning.hidden === undefined) {
      importWarning.hidden = true;
    }
  }

  private getModal(id: string): HTMLElement | null {
    return (
      (this.container.querySelector?.(`#${id}`) as HTMLElement | null) ||
      (typeof document !== 'undefined' ? document.getElementById(id) : null)
    );
  }

  private query<T extends HTMLElement = HTMLElement>(selector: string): T | null {
    return (
      (this.container.querySelector?.(selector) as T | null) ||
      (typeof document !== 'undefined' ? (document.querySelector?.(selector) as T | null) : null)
    );
  }

  public showDialog(dialog: HTMLElement | null): void {
    if (!dialog) return;
    if (typeof document !== 'undefined') {
      this.dialogTrigger = (document.activeElement as HTMLElement | null) || null;
    }
    dialog.hidden = false;
    dialog.removeAttribute?.('hidden');
    const closeBtn = dialog.querySelector?.('.medoc-modal-close') as HTMLElement | null;
    closeBtn?.focus?.();
  }

  public hideDialog(dialog: HTMLElement | null): void {
    if (!dialog || dialog.hidden) return;
    dialog.hidden = true;
    dialog.setAttribute?.('hidden', '');
    this.dialogTrigger?.focus?.();
    this.dialogTrigger = null;
  }

  public getOpenModal(): HTMLElement | null {
    for (const id of this.modalIds) {
      const el = this.getModal(id);
      if (el && !el.hidden) return el;
    }
    return null;
  }

  public hasOpenModal(): boolean {
    return this.getOpenModal() !== null;
  }

  public handleKeydown(e: KeyboardEvent): boolean {
    const dialog = this.getOpenModal();
    if (!dialog) return false;

    if (e.key === 'Escape') {
      e.preventDefault?.();
      this.hideDialog(dialog);
      return true;
    }

    if (e.key === 'Tab') {
      const focusables = this.collectFocusableElements(dialog);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (first && last && typeof document !== 'undefined') {
        const active = document.activeElement as HTMLElement | null;
        const inDialog = active ? Boolean(dialog.contains?.(active)) : false;
        if (!inDialog || active === (e.shiftKey ? first : last)) {
          e.preventDefault?.();
          (e.shiftKey ? last : first).focus?.();
        }
      }
      return true;
    }

    return true;
  }

  private collectFocusableElements(root: HTMLElement): HTMLElement[] {
    const found: HTMLElement[] = [];
    const seen = new Set<HTMLElement>();
    try {
      const list = root.querySelectorAll?.('button, input, textarea, select, a[href]');
      if (list && typeof list.forEach === 'function' && list.length > 0) {
        list.forEach((el: any) => {
          if (!el.disabled && !el.hidden && !seen.has(el)) {
            seen.add(el);
            found.push(el);
          }
        });
        return found;
      }
    } catch {
      // Fallback for simple mock-dom selectors
    }
    const tags = ['button', 'input', 'textarea', 'select', 'a'];
    for (const tag of tags) {
      const list = root.querySelectorAll?.(tag) ?? [];
      list.forEach((el: any) => {
        if (!el.disabled && !el.hidden && !seen.has(el)) {
          seen.add(el);
          found.push(el);
        }
      });
    }
    return found;
  }

  private isSafeImagePreviewSrc(src: string): boolean {
    return /^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(src.trim());
  }

  private bindInternalModals(): void {
    // Backdrop click-to-close on all managed modals
    for (const id of this.modalIds) {
      const modalEl = this.getModal(id);
      modalEl?.addEventListener?.('click', (e: Event) => {
        if (e.target === modalEl) {
          this.hideDialog(modalEl);
        }
      });
    }
    // Table modal wiring
    const tableModal = this.getModal('table-insert-modal');
    const rowsInput = this.query<HTMLInputElement>('#input-table-rows');
    const colsInput = this.query<HTMLInputElement>('#input-table-cols');
    const gridLabel = this.query('#table-grid-label');
    const gridPicker = this.query('#table-grid-picker');

    const syncGridVisual = (r: number, c: number) => {
      if (rowsInput) rowsInput.value = String(r);
      if (colsInput) colsInput.value = String(c);
      if (gridLabel) gridLabel.textContent = `${r} × ${c} ตาราง`;
      const cells = gridPicker?.querySelectorAll?.('.medoc-table-grid-cell') ?? [];
      cells.forEach((cell: any) => {
        const cr = parseInt(cell.dataset?.row || cell.getAttribute?.('data-row') || '0', 10);
        const cc = parseInt(cell.dataset?.col || cell.getAttribute?.('data-col') || '0', 10);
        cell.classList?.toggle?.('selected', cr <= r && cc <= c);
      });
    };

    const tableCells = gridPicker?.querySelectorAll?.('.medoc-table-grid-cell') ?? [];
    tableCells.forEach((cell: any) => {
      const readDims = () => ({
        r: parseInt(cell.dataset?.row || cell.getAttribute?.('data-row') || '3', 10),
        c: parseInt(cell.dataset?.col || cell.getAttribute?.('data-col') || '3', 10),
      });
      cell.addEventListener?.('mouseenter', () => {
        const { r, c } = readDims();
        syncGridVisual(r, c);
      });
      cell.addEventListener?.('click', () => {
        const { r, c } = readDims();
        syncGridVisual(r, c);
        const cb = this.tableCallback;
        this.tableCallback = null;
        this.hideDialog(tableModal);
        cb?.(r, c);
      });
    });

    const syncFromInputs = () => {
      const r = Math.max(1, Math.min(20, parseInt(rowsInput?.value || '3', 10) || 3));
      const c = Math.max(1, Math.min(12, parseInt(colsInput?.value || '3', 10) || 3));
      syncGridVisual(r, c);
    };
    rowsInput?.addEventListener?.('input', syncFromInputs);
    colsInput?.addEventListener?.('input', syncFromInputs);

    this.query('#btn-close-table')?.addEventListener?.('click', () => this.hideDialog(tableModal));
    this.query('#btn-table-cancel')?.addEventListener?.('click', () => this.hideDialog(tableModal));
    this.query('#btn-table-confirm')?.addEventListener?.('click', () => {
      const r = Math.max(1, Math.min(20, parseInt(rowsInput?.value || '3', 10) || 3));
      const c = Math.max(1, Math.min(12, parseInt(colsInput?.value || '3', 10) || 3));
      const cb = this.tableCallback;
      this.tableCallback = null;
      this.hideDialog(tableModal);
      cb?.(r, c);
    });

    // Image modal wiring
    const imageModal = this.getModal('image-insert-modal');
    const tabLocal = this.query('#btn-img-tab-local');
    const tabUrl = this.query('#btn-img-tab-url');
    const panelLocal = this.query('#img-panel-local');
    const panelUrl = this.query('#img-panel-url');
    const fileInput = this.query<HTMLInputElement>('#input-image-file');
    const urlInput = this.query<HTMLInputElement>('#input-image-url');
    const altInput = this.query<HTMLInputElement>('#input-image-alt');
    const previewEl = this.query('#image-modal-preview');

    const updateImgPreview = (src: string) => {
      if (!previewEl) return;
      if (!src) {
        this.imageSelectedSrc = '';
        previewEl.innerHTML = '<span style="font-size: 12px; color: var(--medoc-text-sub);">ตัวอย่างรูปภาพจะแสดงที่นี่</span>';
      } else if (!this.isSafeImagePreviewSrc(src)) {
        this.imageSelectedSrc = '';
        previewEl.innerHTML = '<span style="font-size: 12px; color: var(--medoc-danger);">URL ไม่รองรับ โปรดใช้ https://, http:// หรือไฟล์รูปภาพจากเครื่อง</span>';
      } else {
        this.imageSelectedSrc = src;
        previewEl.innerHTML = `<img src="${escapeHtml(src)}" alt="Preview" />`;
      }
    };

    tabLocal?.addEventListener?.('click', () => {
      if (panelLocal) panelLocal.hidden = false;
      if (panelUrl) panelUrl.hidden = true;
      tabLocal.classList?.add?.('medoc-btn-primary');
      tabUrl?.classList?.remove?.('medoc-btn-primary');
    });
    tabUrl?.addEventListener?.('click', () => {
      if (panelLocal) panelLocal.hidden = true;
      if (panelUrl) panelUrl.hidden = false;
      tabUrl.classList?.add?.('medoc-btn-primary');
      tabLocal?.classList?.remove?.('medoc-btn-primary');
      urlInput?.focus?.();
    });

    fileInput?.addEventListener?.('change', () => {
      const file = fileInput.files?.[0];
      if (!file || typeof FileReader === 'undefined') return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          updateImgPreview(reader.result);
        }
      };
      reader.readAsDataURL(file);
    });

    urlInput?.addEventListener?.('input', () => {
      updateImgPreview(urlInput.value.trim());
    });

    this.query('#btn-close-image')?.addEventListener?.('click', () => this.hideDialog(imageModal));
    this.query('#btn-image-cancel')?.addEventListener?.('click', () => this.hideDialog(imageModal));
    this.query('#btn-image-confirm')?.addEventListener?.('click', () => {
      const src = this.imageSelectedSrc || urlInput?.value?.trim() || '';
      const alt = altInput?.value?.trim() || 'รูปภาพแทรก';
      if (!src) {
        this.showToast('กรุณาเลือกไฟล์รูปภาพหรือระบุ URL ก่อนแทรก', 'warning');
        return;
      }
      const cb = this.imageCallback;
      this.imageCallback = null;
      this.hideDialog(imageModal);
      cb?.(src, alt);
    });

    // Math modal wiring
    const mathModal = this.getModal('math-insert-modal');
    const mathInput = this.query<HTMLTextAreaElement>('#input-math-latex');
    const mathPreview = this.query('#math-modal-preview');

    const refreshMathPreview = () => {
      const latex = mathInput?.value || '';
      if (!mathPreview) return;
      if (!latex.trim()) {
        mathPreview.innerHTML = '<span style="font-size: 12px; color: var(--medoc-text-sub);">ตัวอย่างสมการ KaTeX</span>';
        return;
      }
      mathPreview.innerHTML = this.renderKatexSafe(latex);
    };

    mathInput?.addEventListener?.('input', refreshMathPreview);

    const chips = this.query('#math-quick-chips')?.querySelectorAll?.('.medoc-math-chip') ?? [];
    chips.forEach((chip: any) => {
      chip.addEventListener?.('click', () => {
        const snippet = chip.dataset?.latex || chip.getAttribute?.('data-latex') || '';
        if (!mathInput || !snippet) return;
        const start = mathInput.selectionStart ?? mathInput.value.length;
        const end = mathInput.selectionEnd ?? mathInput.value.length;
        const val = mathInput.value || '';
        mathInput.value = val.slice(0, start) + snippet + val.slice(end);
        mathInput.selectionStart = mathInput.selectionEnd = start + snippet.length;
        refreshMathPreview();
        mathInput.focus?.();
      });
    });

    this.query('#btn-close-math')?.addEventListener?.('click', () => this.hideDialog(mathModal));
    this.query('#btn-math-cancel')?.addEventListener?.('click', () => this.hideDialog(mathModal));
    this.query('#btn-math-confirm')?.addEventListener?.('click', () => {
      const latex = (mathInput?.value || '').trim();
      if (!latex) {
        this.showToast('กรุณาระบุสูตรสมการ LaTeX', 'warning');
        return;
      }
      const renderedHtml = this.renderKatexSafe(latex);
      const cb = this.mathCallback;
      this.mathCallback = null;
      this.hideDialog(mathModal);
      cb?.(latex, renderedHtml);
    });
  }

  private renderKatexSafe(latex: string): string {
    try {
      return katex.renderToString(latex.trim(), {
        displayMode: true,
        throwOnError: false,
        output: 'htmlAndMathml',
      });
    } catch {
      return `<code>$$${escapeHtml(latex)}$$</code>`;
    }
  }

  public openTableModal(onInsert: (rows: number, cols: number) => void): void {
    this.tableCallback = onInsert;
    const rowsInput = this.query<HTMLInputElement>('#input-table-rows');
    const colsInput = this.query<HTMLInputElement>('#input-table-cols');
    const gridLabel = this.query('#table-grid-label');
    if (rowsInput) rowsInput.value = '3';
    if (colsInput) colsInput.value = '3';
    if (gridLabel) gridLabel.textContent = '3 × 3 ตาราง';
    this.showDialog(this.getModal('table-insert-modal'));
  }

  public openImageModal(onInsert: (src: string, alt: string) => void): void {
    this.imageCallback = onInsert;
    this.imageSelectedSrc = '';
    const fileInput = this.query<HTMLInputElement>('#input-image-file');
    const urlInput = this.query<HTMLInputElement>('#input-image-url');
    const altInput = this.query<HTMLInputElement>('#input-image-alt');
    const previewEl = this.query('#image-modal-preview');
    if (fileInput) fileInput.value = '';
    if (urlInput) urlInput.value = '';
    if (altInput) altInput.value = '';
    if (previewEl) {
      previewEl.innerHTML = '<span style="font-size: 12px; color: var(--medoc-text-sub);">ตัวอย่างรูปภาพจะแสดงที่นี่</span>';
    }
    this.showDialog(this.getModal('image-insert-modal'));
  }

  public openMathModal(
    initialLatex: string,
    onConfirm: (latex: string, renderedHtml: string) => void
  ): void {
    this.mathCallback = onConfirm;
    const mathInput = this.query<HTMLTextAreaElement>('#input-math-latex');
    const mathPreview = this.query('#math-modal-preview');
    const seed = initialLatex || 'E = mc^2';
    if (mathInput) mathInput.value = seed;
    if (mathPreview) mathPreview.innerHTML = this.renderKatexSafe(seed);
    this.showDialog(this.getModal('math-insert-modal'));
    mathInput?.focus?.();
  }

  public showToast(message: string, type: ToastType = 'info', durationMs = 3200): void {
    if (typeof document === 'undefined') return;
    const stack = this.query('#medoc-toast-stack');
    if (!stack) return;

    const toast = document.createElement('div');
    toast.className = `medoc-toast medoc-toast--${type}`;
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    stack.appendChild(toast);

    const timer = setTimeout(() => {
      this.toastTimers.delete(timer);
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, durationMs);
    this.toastTimers.add(timer);
  }

  public destroy(): void {
    for (const timer of this.toastTimers) {
      clearTimeout(timer);
    }
    this.toastTimers.clear();
  }
}
