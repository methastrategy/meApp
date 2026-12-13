/**
 * @file SidebarPanel.ts
 * Sidebar renderer for Document Vault list (with DOCX/MD badges) and click-to-scroll TOC outline.
 */

import { escapeHtml } from '../engines/MarkdownEngine.js';
import type { VaultDocument } from '../engines/VaultManager.js';
import { icon } from './Icons.js';

export type SidebarTabId = 'files' | 'toc';

export interface SidebarRenderOptions {
  tab: SidebarTabId;
  documents: VaultDocument[];
  activeDocId: string;
  paperPageEl: HTMLElement | null;
  onSelectDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => void;
}

export class SidebarPanel {
  private sidebarEl: HTMLElement;
  private contentEl: HTMLElement;
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(sidebarEl: HTMLElement, contentEl: HTMLElement) {
    this.sidebarEl = sidebarEl;
    this.contentEl = contentEl;
  }

  public setCollapsed(collapsed: boolean, toggleBtn?: HTMLElement | null): void {
    this.sidebarEl.classList?.toggle?.('collapsed', collapsed);
    toggleBtn?.setAttribute?.('aria-expanded', String(!collapsed));
  }

  public render(options: SidebarRenderOptions): void {
    if (typeof document === 'undefined') return;
    const { tab, documents, activeDocId, paperPageEl, onSelectDoc, onDeleteDoc } = options;

    const tabToc = this.sidebarEl.querySelector?.('#tab-toc') || document.getElementById('tab-toc');
    const tabFiles = this.sidebarEl.querySelector?.('#tab-files') || document.getElementById('tab-files');
    tabToc?.setAttribute?.('aria-pressed', String(tab === 'toc'));
    tabFiles?.setAttribute?.('aria-pressed', String(tab === 'files'));

    if (tab === 'toc') {
      this.renderToc(paperPageEl);
    } else {
      this.renderDocuments(documents, activeDocId, onSelectDoc, onDeleteDoc);
    }
  }

  private renderToc(paperPageEl: HTMLElement | null): void {
    const headingNodes = this.collectHeadingNodes(paperPageEl);
    if (headingNodes.length === 0) {
      this.contentEl.innerHTML = '<p class="medoc-empty">เพิ่มหัวข้อด้วย H1, H2 เพื่อดูโครงสร้างเอกสาร</p>';
      return;
    }

    this.contentEl.innerHTML = headingNodes
      .map((node, idx) => {
        const level = Math.min(3, Math.max(1, parseInt(node.tagName.charAt(1), 10) || 1));
        const text = (node.textContent || '').trim() || '(หัวข้อว่าง)';
        return `<button type="button" class="medoc-toc-item level-${level}" data-line="${idx + 1}" data-toc-idx="${idx}">${escapeHtml(text)}</button>`;
      })
      .join('');

    const items = this.contentEl.querySelectorAll?.('.medoc-toc-item') ?? [];
    items.forEach((btn: any, idx: number) => {
      btn.addEventListener?.('click', () => {
        const rawIdx = btn.dataset?.tocIdx ?? btn.getAttribute?.('data-toc-idx');
        const targetIdx = rawIdx !== undefined && rawIdx !== null ? parseInt(String(rawIdx), 10) : idx;
        const targetNode = headingNodes[targetIdx];
        if (!targetNode) return;
        this.scrollToHeading(targetNode);
      });
    });
  }

  private renderDocuments(
    docs: VaultDocument[],
    activeDocId: string,
    onSelectDoc: (docId: string) => void,
    onDeleteDoc: (docId: string) => void
  ): void {
    this.contentEl.innerHTML = docs
      .map(doc => {
        const isDocx = doc.format === 'docx' || doc.name.toLowerCase().endsWith('.docx');
        const badgeClass = isDocx ? 'medoc-doc-badge--docx' : 'medoc-doc-badge--md';
        const badgeLabel = isDocx ? 'DOCX' : doc.format === 'text' ? 'TXT' : 'MD';
        const isActive = doc.id === activeDocId;
        return `
          <div class="medoc-doc-list-item ${isActive ? 'active' : ''}" data-doc-id="${escapeHtml(doc.id)}">
            <button type="button" class="medoc-doc-open" ${isActive ? 'aria-current="true"' : ''}>
              <span class="medoc-doc-badge ${badgeClass}">${badgeLabel}</span>
              <span class="medoc-doc-name">${escapeHtml(doc.name)}</span>
            </button>
            ${
              docs.length > 1
                ? `<button type="button" class="btn-del-doc" aria-label="ลบ ${escapeHtml(doc.name)}" title="ลบเอกสาร">${icon('close', 14)}</button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    const rows = this.contentEl.querySelectorAll?.('.medoc-doc-list-item') ?? [];
    rows.forEach((el: any) => {
      el.addEventListener?.('click', (e: any) => {
        const target = e?.target as HTMLElement | null;
        const docId = el.dataset?.docId || el.getAttribute?.('data-doc-id') || '';
        if (!docId) return;

        const isDeleteBtn =
          Boolean(target?.classList?.contains?.('btn-del-doc')) ||
          Boolean(target?.closest?.('.btn-del-doc'));
        if (isDeleteBtn) {
          e?.stopPropagation?.();
          onDeleteDoc(docId);
          return;
        }
        onSelectDoc(docId);
      });
    });
  }

  private collectHeadingNodes(root: HTMLElement | null): HTMLElement[] {
    const result: HTMLElement[] = [];
    if (!root) return result;

    const walk = (node: any) => {
      const children = node?.children;
      if (!children || typeof children.length !== 'number') return;
      for (let i = 0; i < children.length; i++) {
        const child = children[i] as HTMLElement;
        const tag = child.tagName?.toUpperCase?.();
        if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
          result.push(child);
        }
        walk(child);
      }
    };

    walk(root);
    return result;
  }

  private scrollToHeading(targetNode: HTMLElement): void {
    try {
      (targetNode as any).scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    } catch {
      try {
        (targetNode as any).scrollIntoView?.();
      } catch {
        // Guarded for mock-dom
      }
    }

    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
      this.highlightTimer = null;
    }

    targetNode.classList?.add?.('medoc-toc-highlight');
    this.highlightTimer = setTimeout(() => {
      targetNode.classList?.remove?.('medoc-toc-highlight');
      this.highlightTimer = null;
    }, 1200);
  }

  public destroy(): void {
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
      this.highlightTimer = null;
    }
  }
}
