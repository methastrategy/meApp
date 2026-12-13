/**
 * @file FloatingContextBar.ts
 * Contextual floating toolbar for tables, images, and KaTeX math blocks inside paperPageEl.
 */

import { icon } from './Icons.js';

export interface FloatingContextBarOptions {
  onContentChange?: () => void;
  onEditMath?: (mathEl: HTMLElement, latex: string) => void;
}

type ContextKind = 'table' | 'image' | 'math';

export class FloatingContextBar {
  private container: HTMLElement;
  private paperPageEl: HTMLElement;
  private options: FloatingContextBarOptions;
  private barEl: HTMLElement;
  private activeTarget: HTMLElement | null = null;
  private activeKind: ContextKind | null = null;

  private boundOnPaperInteract: (e: Event) => void;
  private boundOnCanvasScroll: () => void;
  private boundOnDocClick: (e: Event) => void;

  constructor(
    container: HTMLElement,
    paperPageEl: HTMLElement,
    options: FloatingContextBarOptions = {}
  ) {
    this.container = container;
    this.paperPageEl = paperPageEl;
    this.options = options;

    this.barEl = document.createElement('div');
    this.barEl.id = 'medoc-floating-bar';
    this.barEl.className = 'medoc-floating-bar';
    this.barEl.setAttribute('role', 'toolbar');
    this.barEl.setAttribute('aria-label', 'เครื่องมือบริบท');
    this.barEl.hidden = true;

    const shell = this.container.querySelector?.('#medoc-shell') || this.container;
    shell.appendChild(this.barEl);

    this.boundOnPaperInteract = (e: Event) => this.handlePaperInteraction(e);
    this.boundOnCanvasScroll = () => this.reposition();
    this.boundOnDocClick = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (this.barEl.contains?.(target) || this.paperPageEl.contains?.(target)) return;
      this.hide();
    };

    this.paperPageEl.addEventListener?.('click', this.boundOnPaperInteract);
    this.paperPageEl.addEventListener?.('keyup', this.boundOnPaperInteract);
    const canvas = this.container.querySelector?.('#medoc-paper-canvas');
    canvas?.addEventListener?.('scroll', this.boundOnCanvasScroll);
    if (typeof document !== 'undefined') {
      document.addEventListener?.('click', this.boundOnDocClick);
    }
  }

  private handlePaperInteraction(e: Event): void {
    const rawTarget = (e.target as HTMLElement | null) || this.getSelectionElement();
    if (!rawTarget) {
      this.hide();
      return;
    }

    const mathEl = rawTarget.closest?.('.medoc-math-display') as HTMLElement | null;
    if (mathEl && this.paperPageEl.contains?.(mathEl)) {
      this.showFor('math', mathEl);
      return;
    }

    if (rawTarget.tagName?.toUpperCase?.() === 'IMG') {
      this.showFor('image', rawTarget);
      return;
    }

    const cellOrTable =
      (rawTarget.closest?.('td') as HTMLElement | null) ||
      (rawTarget.closest?.('th') as HTMLElement | null) ||
      (rawTarget.closest?.('table') as HTMLElement | null);

    if (cellOrTable && this.paperPageEl.contains?.(cellOrTable)) {
      this.showFor('table', cellOrTable);
      return;
    }

    this.hide();
  }

  private getSelectionElement(): HTMLElement | null {
    if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return null;
    try {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      const node = sel.anchorNode;
      if (!node) return null;
      return (node as any).nodeType === 3 ? (node.parentNode as HTMLElement | null) : (node as HTMLElement);
    } catch {
      return null;
    }
  }

  public showFor(kind: ContextKind, target: HTMLElement): void {
    this.activeKind = kind;
    this.activeTarget = target;
    this.renderButtons(kind, target);
    this.barEl.hidden = false;
    this.barEl.removeAttribute?.('hidden');
    this.reposition();
  }

  public hide(): void {
    this.activeKind = null;
    this.activeTarget = null;
    this.barEl.hidden = true;
    this.barEl.setAttribute?.('hidden', '');
  }

  private reposition(): void {
    if (this.barEl.hidden || !this.activeTarget) return;
    if (typeof this.activeTarget.getBoundingClientRect !== 'function') return;

    try {
      const rect = this.activeTarget.getBoundingClientRect();
      const canvas = this.container.querySelector?.('#medoc-paper-canvas') as HTMLElement | null;
      const canvasRect = typeof canvas?.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
      const minTop = canvasRect ? Math.max(8, canvasRect.top + 8) : 64;
      const winHeight = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 900;
      const winWidth = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
      const maxTop = Math.max(minTop, winHeight - 48);

      let top = rect.top - 44;
      if (top < minTop) {
        top = rect.bottom + 8;
      }
      top = Math.max(minTop, Math.min(top, maxTop));

      const barWidth = this.barEl.offsetWidth || 260;
      const left = Math.max(12, Math.min(rect.left, winWidth - barWidth - 12));

      this.barEl.style.top = `${Math.round(top)}px`;
      this.barEl.style.left = `${Math.round(left)}px`;
    } catch {
      // Guarded for mock-dom
    }
  }

  private renderButtons(kind: ContextKind, target: HTMLElement): void {
    if (kind === 'table') {
      this.barEl.innerHTML = `
        <button type="button" class="medoc-btn-sm" data-act="add-row" title="เพิ่มแถวด้านล่าง">${icon('plus-row', 14)}<span>+ แถว</span></button>
        <button type="button" class="medoc-btn-sm" data-act="add-col" title="เพิ่มคอลัมน์ด้านขวา">${icon('plus-col', 14)}<span>+ คอลัมน์</span></button>
        <span class="medoc-floating-sep"></span>
        <button type="button" class="medoc-btn-sm" data-act="del-row" title="ลบแถวปัจจุบัน">ลบแถว</button>
        <button type="button" class="medoc-btn-sm" data-act="del-col" title="ลบคอลัมน์ปัจจุบัน">ลบคอลัมน์</button>
        <button type="button" class="medoc-btn-sm" data-act="del-table" aria-label="ลบตาราง" title="ลบตาราง">${icon('trash', 14)}</button>
      `;
      this.bindTableActions(target);
    } else if (kind === 'image') {
      const currentWidth = target.style?.width || '';
      this.barEl.innerHTML = `
        <button type="button" class="medoc-btn-sm ${currentWidth === '25%' ? 'active' : ''}" data-w="25%">25%</button>
        <button type="button" class="medoc-btn-sm ${currentWidth === '50%' ? 'active' : ''}" data-w="50%">50%</button>
        <button type="button" class="medoc-btn-sm ${currentWidth === '75%' ? 'active' : ''}" data-w="75%">75%</button>
        <button type="button" class="medoc-btn-sm ${currentWidth === '100%' ? 'active' : ''}" data-w="100%">100%</button>
        <span class="medoc-floating-sep"></span>
        <button type="button" class="medoc-btn-sm" data-align="left" aria-label="ชิดซ้าย" title="ชิดซ้าย">${icon('align-left', 14)}</button>
        <button type="button" class="medoc-btn-sm" data-align="center" aria-label="กึ่งกลาง" title="กึ่งกลาง">${icon('align-center', 14)}</button>
        <button type="button" class="medoc-btn-sm" data-align="right" aria-label="ชิดขวา" title="ชิดขวา">${icon('align-right', 14)}</button>
        <span class="medoc-floating-sep"></span>
        <button type="button" class="medoc-btn-sm" data-act="del-img" aria-label="ลบรูปภาพ" title="ลบรูปภาพ">${icon('trash', 14)}</button>
      `;
      this.bindImageActions(target);
    } else if (kind === 'math') {
      this.barEl.innerHTML = `
        <button type="button" class="medoc-btn-sm" data-act="edit-math">${icon('math', 14)}<span>แก้ไขสมการ KaTeX</span></button>
        <button type="button" class="medoc-btn-sm" data-act="del-math" aria-label="ลบสมการ" title="ลบสมการ">${icon('trash', 14)}</button>
      `;
      this.bindMathActions(target);
    }
  }

  private bindTableActions(target: HTMLElement): void {
    const table = (target.tagName?.toUpperCase?.() === 'TABLE'
      ? target
      : target.closest?.('table')) as HTMLTableElement | null;
    const cell = (target.tagName?.toUpperCase?.() === 'TD' || target.tagName?.toUpperCase?.() === 'TH'
      ? target
      : null) as HTMLTableCellElement | null;
    const row = (cell?.parentNode as HTMLTableRowElement | null) || null;

    if (!table) return;

    this.barEl.querySelectorAll?.('[data-act]')?.forEach((btn: any) => {
      btn.addEventListener?.('click', (e: Event) => {
        e.stopPropagation?.();
        const act = btn.dataset?.act || btn.getAttribute?.('data-act');
        if (act === 'add-row') {
          this.addTableRow(table, row);
        } else if (act === 'add-col') {
          this.addTableCol(table, cell);
        } else if (act === 'del-row') {
          this.deleteTableRow(table, row);
        } else if (act === 'del-col') {
          this.deleteTableCol(table, cell);
        } else if (act === 'del-table') {
          table.parentNode?.removeChild?.(table);
          this.hide();
        }
        this.options.onContentChange?.();
      });
    });
  }

  private addTableRow(table: HTMLTableElement, refRow: HTMLTableRowElement | null): void {
    const rows = table.querySelectorAll?.('tr') ?? [];
    const sampleRow = refRow || (rows[rows.length - 1] as HTMLTableRowElement | undefined);
    const colCount = Math.max(1, sampleRow?.children?.length || 1);
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement('td');
      td.style.border = '1px solid #d1d5db';
      td.style.padding = '8px';
      td.innerHTML = '&nbsp;';
      newRow.appendChild(td);
    }
    const refParent = refRow?.parentNode as HTMLElement | null;
    if (refParent?.tagName?.toUpperCase?.() === 'THEAD') {
      let tbody = table.querySelector?.('tbody') as HTMLElement | null;
      if (!tbody) {
        tbody = document.createElement('tbody');
        table.appendChild(tbody);
      }
      const firstBodyRow = tbody.firstChild || null;
      if (firstBodyRow && typeof tbody.insertBefore === 'function') {
        tbody.insertBefore(newRow, firstBodyRow);
      } else {
        tbody.appendChild(newRow);
      }
      return;
    }
    const container = refParent || table.querySelector?.('tbody') || table;
    if (refRow && typeof container.insertBefore === 'function') {
      container.insertBefore(newRow, refRow.nextSibling);
    } else {
      container.appendChild(newRow);
    }
  }

  private addTableCol(table: HTMLTableElement, refCell: HTMLTableCellElement | null): void {
    const refRow = refCell?.parentNode as HTMLTableRowElement | null;
    const colIndex = refRow ? Array.from(refRow.children).indexOf(refCell!) : -1;
    const rows = table.querySelectorAll?.('tr') ?? [];
    rows.forEach((tr: any) => {
      const isHeader = tr.parentNode?.tagName?.toUpperCase?.() === 'THEAD' || tr.children?.[0]?.tagName?.toUpperCase?.() === 'TH';
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      newCell.style.border = '1px solid #d1d5db';
      newCell.style.padding = '8px';
      newCell.innerHTML = isHeader ? 'หัวข้อ' : '&nbsp;';
      if (colIndex >= 0 && colIndex + 1 < tr.children.length && typeof tr.insertBefore === 'function') {
        tr.insertBefore(newCell, tr.children[colIndex + 1]);
      } else {
        tr.appendChild(newCell);
      }
    });
  }

  private deleteTableRow(table: HTMLTableElement, refRow: HTMLTableRowElement | null): void {
    const rows = table.querySelectorAll?.('tr') ?? [];
    if (rows.length <= 1) {
      table.parentNode?.removeChild?.(table);
      this.hide();
      return;
    }
    const targetRow = refRow || rows[rows.length - 1];
    targetRow?.parentNode?.removeChild?.(targetRow);
    this.hide();
  }

  private deleteTableCol(table: HTMLTableElement, refCell: HTMLTableCellElement | null): void {
    const refRow = refCell?.parentNode as HTMLTableRowElement | null;
    const colIndex = refRow ? Math.max(0, Array.from(refRow.children).indexOf(refCell!)) : 0;
    const rows = table.querySelectorAll?.('tr') ?? [];
    const maxCols = rows[0]?.children?.length || 0;
    if (maxCols <= 1) {
      table.parentNode?.removeChild?.(table);
      this.hide();
      return;
    }
    rows.forEach((tr: any) => {
      const targetCell = tr.children?.[colIndex] || tr.children?.[tr.children.length - 1];
      if (targetCell) tr.removeChild?.(targetCell);
    });
    this.hide();
  }

  private bindImageActions(img: HTMLElement): void {
    const widthBtns = this.barEl.querySelectorAll?.('[data-w]') ?? [];
    widthBtns.forEach((btn: any) => {
      btn.addEventListener?.('click', (e: Event) => {
        e.stopPropagation?.();
        const w = btn.dataset?.w || btn.getAttribute?.('data-w');
        if (w) {
          img.style.width = w;
          img.style.height = 'auto';
          widthBtns.forEach((b: any) => {
            const bw = b.dataset?.w || b.getAttribute?.('data-w');
            b.classList?.toggle?.('active', bw === w);
          });
          this.options.onContentChange?.();
          this.reposition();
        }
      });
    });

    this.barEl.querySelectorAll?.('[data-align]')?.forEach((btn: any) => {
      btn.addEventListener?.('click', (e: Event) => {
        e.stopPropagation?.();
        const align = btn.dataset?.align || btn.getAttribute?.('data-align');
        img.style.display = 'block';
        if (align === 'left') {
          img.style.marginLeft = '0';
          img.style.marginRight = 'auto';
        } else if (align === 'center') {
          img.style.marginLeft = 'auto';
          img.style.marginRight = 'auto';
        } else if (align === 'right') {
          img.style.marginLeft = 'auto';
          img.style.marginRight = '0';
        }
        this.options.onContentChange?.();
        this.reposition();
      });
    });

    this.barEl.querySelector?.('[data-act="del-img"]')?.addEventListener?.('click', (e: Event) => {
      e.stopPropagation?.();
      img.parentNode?.removeChild?.(img);
      this.hide();
      this.options.onContentChange?.();
    });
  }

  private bindMathActions(mathEl: HTMLElement): void {
    this.barEl.querySelector?.('[data-act="edit-math"]')?.addEventListener?.('click', (e: Event) => {
      e.stopPropagation?.();
      const latex = mathEl.getAttribute?.('data-latex') || '';
      this.options.onEditMath?.(mathEl, latex);
    });

    this.barEl.querySelector?.('[data-act="del-math"]')?.addEventListener?.('click', (e: Event) => {
      e.stopPropagation?.();
      mathEl.parentNode?.removeChild?.(mathEl);
      this.hide();
      this.options.onContentChange?.();
    });
  }

  public destroy(): void {
    this.paperPageEl.removeEventListener?.('click', this.boundOnPaperInteract);
    this.paperPageEl.removeEventListener?.('keyup', this.boundOnPaperInteract);
    const canvas = this.container.querySelector?.('#medoc-paper-canvas');
    canvas?.removeEventListener?.('scroll', this.boundOnCanvasScroll);
    if (typeof document !== 'undefined') {
      document.removeEventListener?.('click', this.boundOnDocClick);
    }
    this.barEl.parentNode?.removeChild?.(this.barEl);
  }
}
