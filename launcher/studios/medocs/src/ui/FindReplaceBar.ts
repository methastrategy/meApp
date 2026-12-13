/**
 * @file FindReplaceBar.ts
 * Inline Find & Replace bar (#medoc-find-bar) operating strictly on text nodes inside paperPageEl.
 */

import { icon } from './Icons.js';

export interface FindReplaceBarOptions {
  onContentChange?: () => void;
  onClose?: () => void;
}

export class FindReplaceBar {
  private container: HTMLElement;
  private paperPageEl: HTMLElement;
  private options: FindReplaceBarOptions;

  private barEl!: HTMLElement;
  private findInputEl!: HTMLInputElement;
  private replaceInputEl!: HTMLInputElement;
  private countEl!: HTMLElement;

  private matchNodes: HTMLElement[] = [];
  private activeIndex = -1;

  constructor(
    container: HTMLElement,
    paperPageEl: HTMLElement,
    options: FindReplaceBarOptions = {}
  ) {
    this.container = container;
    this.paperPageEl = paperPageEl;
    this.options = options;
    this.mount();
    this.bindEvents();
  }

  private mount(): void {
    this.barEl = document.createElement('div');
    this.barEl.id = 'medoc-find-bar';
    this.barEl.className = 'medoc-find-bar';
    this.barEl.setAttribute('role', 'search');
    this.barEl.setAttribute('aria-label', 'ค้นหาและแทนที่');
    this.barEl.hidden = true;
    this.barEl.innerHTML = `
      <div class="medoc-find-group">
        ${icon('find', 16)}
        <input type="text" id="medoc-find-input" class="medoc-find-input" placeholder="ค้นหาในเอกสาร…" aria-label="ค้นหา" />
        <span class="medoc-find-count" id="medoc-find-count">0/0</span>
        <button type="button" class="medoc-btn medoc-btn-sm" id="btn-find-prev" title="ก่อนหน้า">${icon('chevron-up', 14)}</button>
        <button type="button" class="medoc-btn medoc-btn-sm" id="btn-find-next" title="ถัดไป">${icon('chevron-down', 14)}</button>
      </div>
      <div class="medoc-find-group">
        ${icon('replace', 16)}
        <input type="text" id="medoc-replace-input" class="medoc-find-input" placeholder="แทนที่ด้วย…" aria-label="แทนที่ด้วย" />
        <button type="button" class="medoc-btn medoc-btn-sm" id="btn-find-replace-one">แทนที่</button>
        <button type="button" class="medoc-btn medoc-btn-sm" id="btn-find-replace-all">แทนที่ทั้งหมด</button>
      </div>
      <button type="button" class="medoc-btn medoc-btn-sm" id="btn-find-close" aria-label="ปิดแถบค้นหา" title="ปิด (Esc)">${icon('close', 14)}</button>
    `;

    const workspace = this.container.querySelector?.('.medoc-workspace');
    const shell = this.container.querySelector?.('#medoc-shell') || this.container;
    if (workspace && typeof shell.insertBefore === 'function') {
      shell.insertBefore(this.barEl, workspace);
    } else {
      shell.appendChild(this.barEl);
    }

    this.findInputEl = this.barEl.querySelector('#medoc-find-input') as HTMLInputElement;
    this.replaceInputEl = this.barEl.querySelector('#medoc-replace-input') as HTMLInputElement;
    this.countEl = this.barEl.querySelector('#medoc-find-count') as HTMLElement;
  }

  private bindEvents(): void {
    this.findInputEl?.addEventListener?.('input', () => this.search());
    this.findInputEl?.addEventListener?.('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault?.();
        if (e.shiftKey) this.findPrev();
        else this.findNext();
      } else if (e.key === 'Escape') {
        e.preventDefault?.();
        this.close();
      }
    });

    this.replaceInputEl?.addEventListener?.('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault?.();
        this.replaceCurrent();
      } else if (e.key === 'Escape') {
        e.preventDefault?.();
        this.close();
      }
    });

    this.barEl.querySelector?.('#btn-find-prev')?.addEventListener?.('click', () => this.findPrev());
    this.barEl.querySelector?.('#btn-find-next')?.addEventListener?.('click', () => this.findNext());
    this.barEl.querySelector?.('#btn-find-replace-one')?.addEventListener?.('click', () => this.replaceCurrent());
    this.barEl.querySelector?.('#btn-find-replace-all')?.addEventListener?.('click', () => this.replaceAll());
    this.barEl.querySelector?.('#btn-find-close')?.addEventListener?.('click', () => this.close());
  }

  public isOpen(): boolean {
    return !this.barEl.hidden;
  }

  public open(): void {
    this.barEl.hidden = false;
    this.barEl.removeAttribute?.('hidden');
    this.findInputEl?.focus?.();
    this.findInputEl?.select?.();
    if (this.findInputEl?.value) {
      this.search();
    }
  }

  public close(restoreFocus = true): void {
    if (this.barEl.hidden) return;
    this.clearHighlights();
    this.barEl.hidden = true;
    this.barEl.setAttribute?.('hidden', '');
    if (restoreFocus) this.options.onClose?.();
  }

  public search(): void {
    this.clearHighlights();
    const query = this.findInputEl?.value || '';
    if (!query) {
      this.updateCountLabel();
      return;
    }

    const textNodes = this.collectTextNodes(this.paperPageEl);
    const lowerQuery = query.toLowerCase();

    for (const textNode of textNodes) {
      const value = textNode.nodeValue || '';
      const lowerVal = value.toLowerCase();
      if (!lowerVal.includes(lowerQuery)) continue;

      const parent = textNode.parentNode;
      if (!parent || typeof document.createTextNode !== 'function') continue;

      const frag = typeof document.createDocumentFragment === 'function'
        ? document.createDocumentFragment()
        : null;
      if (!frag) continue;

      let cursor = 0;
      let idx = lowerVal.indexOf(lowerQuery, cursor);
      while (idx !== -1) {
        if (idx > cursor) {
          frag.appendChild(document.createTextNode(value.slice(cursor, idx)));
        }
        const mark = document.createElement('mark');
        mark.className = 'medoc-find-match';
        mark.textContent = value.slice(idx, idx + query.length);
        frag.appendChild(mark);
        this.matchNodes.push(mark);

        cursor = idx + query.length;
        idx = lowerVal.indexOf(lowerQuery, cursor);
      }

      if (cursor < value.length) {
        frag.appendChild(document.createTextNode(value.slice(cursor)));
      }

      parent.replaceChild?.(frag, textNode);
    }

    if (this.matchNodes.length > 0) {
      this.activeIndex = 0;
      this.activateMatch(0);
    }
    this.updateCountLabel();
  }

  public findNext(): void {
    if (this.matchNodes.length === 0) {
      this.search();
      return;
    }
    const next = (this.activeIndex + 1) % this.matchNodes.length;
    this.activateMatch(next);
  }

  public findPrev(): void {
    if (this.matchNodes.length === 0) {
      this.search();
      return;
    }
    const prev = (this.activeIndex - 1 + this.matchNodes.length) % this.matchNodes.length;
    this.activateMatch(prev);
  }

  public replaceCurrent(): void {
    if (this.matchNodes.length === 0 || this.activeIndex < 0) return;
    const mark = this.matchNodes[this.activeIndex];
    const replacement = this.replaceInputEl?.value ?? '';
    if (mark && mark.parentNode && typeof document.createTextNode === 'function') {
      const textNode = document.createTextNode(replacement);
      mark.parentNode.replaceChild(textNode, mark);
      this.paperPageEl.normalize?.();
    }
    this.search();
    this.options.onContentChange?.();
  }

  public replaceAll(): void {
    const query = this.findInputEl?.value || '';
    if (!query) return;
    const replacement = this.replaceInputEl?.value ?? '';

    this.clearHighlights();
    const textNodes = this.collectTextNodes(this.paperPageEl);
    const lowerQuery = query.toLowerCase();
    let replacedCount = 0;

    for (const textNode of textNodes) {
      const value = textNode.nodeValue || '';
      const lowerVal = value.toLowerCase();
      if (!lowerVal.includes(lowerQuery)) continue;

      let out = '';
      let cursor = 0;
      let idx = lowerVal.indexOf(lowerQuery, cursor);
      while (idx !== -1) {
        out += value.slice(cursor, idx) + replacement;
        cursor = idx + query.length;
        replacedCount++;
        idx = lowerVal.indexOf(lowerQuery, cursor);
      }
      out += value.slice(cursor);
      textNode.nodeValue = out;
    }

    if (replacedCount > 0) {
      this.paperPageEl.normalize?.();
      this.options.onContentChange?.();
    }
    this.search();
  }

  public clearHighlights(): void {
    if (this.matchNodes.length > 0 && typeof document !== 'undefined' && typeof document.createTextNode === 'function') {
      for (const mark of this.matchNodes) {
        const parent = mark.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        }
      }
      this.paperPageEl.normalize?.();
    }
    this.matchNodes = [];
    this.activeIndex = -1;
    this.updateCountLabel();
  }

  private activateMatch(index: number): void {
    this.matchNodes.forEach((m, i) => {
      m.classList?.toggle?.('medoc-find-match-active', i === index);
    });
    this.activeIndex = index;
    const active = this.matchNodes[index];
    try {
      (active as any)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    } catch {
      try {
        (active as any)?.scrollIntoView?.();
      } catch {
        // Guarded for mock-dom
      }
    }
    this.updateCountLabel();
  }

  private updateCountLabel(): void {
    if (!this.countEl) return;
    if (this.matchNodes.length === 0) {
      this.countEl.textContent = '0/0';
    } else {
      this.countEl.textContent = `${this.activeIndex + 1}/${this.matchNodes.length}`;
    }
  }

  private collectTextNodes(root: Node): Text[] {
    const nodes: Text[] = [];
    const walk = (node: any) => {
      if (!node) return;
      if (node.nodeType === 3) {
        if (node.nodeValue && node.nodeValue.length > 0) {
          nodes.push(node as Text);
        }
        return;
      }
      if (node.nodeType === 1) {
        const tag = node.tagName?.toUpperCase?.();
        if (tag === 'SCRIPT' || tag === 'STYLE') return;
        if (node.classList?.contains?.('katex') || node.classList?.contains?.('katex-mathml')) return;
      }
      const children = node.childNodes;
      if (!children || typeof children.length !== 'number') return;
      for (let i = 0; i < children.length; i++) {
        walk(children[i]);
      }
    };
    walk(root);
    return nodes;
  }

  public destroy(): void {
    this.clearHighlights();
    this.barEl.parentNode?.removeChild?.(this.barEl);
  }
}
