/**
 * @file WriterApp.ts
 * meDocs Studio — Word-Class WYSIWYG A4 Document & Typography Orchestrator
 * 100% In-Device RAM Privacy & Native OpenXML (.docx) Flow
 */

import { VaultManager, VaultDocument } from '../engines/VaultManager.js';
import { renderMarkdown, renderMarkdownToPaperHtml, sanitizePaperHtmlPreservingMath, computeDocumentStats, escapeHtml } from '../engines/MarkdownEngine.js';
import { hasThaiOrNonWinAnsi, printDocument } from '../engines/PdfExporter.js';
import { loadPaperFonts, renderPaperPages, watchPaperImages, type PaperContent } from '../engines/PaperPages.js';
import { isPageNumberStart, MAX_PAGE_NUMBER_START } from '../engines/PageNumbering.js';
import { exportHtmlToDocx, parseDocxPackage } from '../engines/DocxEngine.js';
import { sanitizeDocumentHtml, toggleThaiNumeralsInHtml } from '../engines/HtmlSanitizer.js';
import { applyThaiWordBreaksToHtml } from '../engines/ThaiWordBreaker.js';
import {
  DOCX_MIME, downloadFile, isDesktop, isDocumentFile, pickDocument, pickSaveDestination,
  readImageDataUrl, supportsFilePicker, writeBrowserFile, type WritableFileHandle,
} from '../engines/BrowserFiles.js';
import {
  RibbonToolbar,
  renderTopbarAndRibbonHtml,
  type RibbonTabId,
  type PaperMarginMode,
  type PaperOrientationMode,
  type EditorViewMode,
} from '../ui/RibbonToolbar.js';
import { SidebarPanel, type SidebarTabId } from '../ui/SidebarPanel.js';
import { ModalManager, renderModalsHtml } from '../ui/ModalManager.js';
import { FloatingContextBar } from '../ui/FloatingContextBar.js';
import { FindReplaceBar } from '../ui/FindReplaceBar.js';

const PRINT_MARGIN_MM: Record<PaperMarginMode, string> = {
  normal: '25.4mm',
  narrow: '12.7mm',
  wide: '38.1mm',
};

const FORMAT_COMMANDS: Array<[string, string, string?]> = [
  ['btn-fmt-bold', 'bold'], ['btn-fmt-italic', 'italic'], ['btn-fmt-underline', 'underline'],
  ['btn-fmt-strike', 'strikeThrough'], ['btn-fmt-sub', 'subscript'], ['btn-fmt-sup', 'superscript'],
  ['btn-fmt-h1', 'formatBlock', '<h1>'], ['btn-fmt-h2', 'formatBlock', '<h2>'],
  ['btn-fmt-h3', 'formatBlock', '<h3>'], ['btn-fmt-quote', 'formatBlock', '<blockquote>'],
  ['btn-align-left', 'justifyLeft'], ['btn-align-center', 'justifyCenter'],
  ['btn-align-right', 'justifyRight'], ['btn-align-justify', 'justifyFull'],
  ['btn-fmt-ul', 'insertUnorderedList'], ['btn-fmt-ol', 'insertOrderedList'],
  ['btn-indent-less', 'outdent'], ['btn-indent-more', 'indent'],
];

export class WriterApp {
  private container: HTMLElement;
  private vault: VaultManager;
  private activeDoc: VaultDocument;
  private viewMode: EditorViewMode = 'page';
  private zenMode = false;
  private sarabunMode = true;
  private sidebarCollapsed = false;
  private sidebarTab: SidebarTabId = 'files';
  private activeRibbonTab: RibbonTabId = 'home';
  private saveInProgress = false;
  private pdfInProgress = false;
  private visiblePageIndex = 0;
  private pageScrollFrame: number | null = null;
  private fitWidth = true;
  private paperResize?: ResizeObserver;
  private importFromHub = false;
  private zoomLevel = 1.0;
  private paperMargin: PaperMarginMode = 'normal';
  private paperOrientation: PaperOrientationMode = 'portrait';
  private renderDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingImport: { file: File; handle?: WritableFileHandle } | null = null;
  private importInProgress = false;
  private loadedPaperState: { docId: string; sourceContent: string; normalizedHtml: string } | null = null;

  private ribbonToolbar = new RibbonToolbar();
  private sidebarPanel!: SidebarPanel;
  private modalManager!: ModalManager;
  private floatingBar!: FloatingContextBar;
  private findReplaceBar!: FindReplaceBar;
  private boundKeydown: (e: KeyboardEvent) => void;
  private boundSelectionChange: () => void;

  private shellEl!: HTMLElement;
  private titleInputEl!: HTMLInputElement;
  private textareaEl!: HTMLTextAreaElement;
  private paperPageEl!: HTMLElement;
  private paperSheetEl!: HTMLElement;
  private paperPagesEl!: HTMLElement;
  private paperHeaderEl!: HTMLElement;
  private paperFooterEl!: HTMLElement;
  private gutterEl!: HTMLElement;
  private previewEl!: HTMLElement;
  private previewPaneEl!: HTMLElement;
  private sidebarEl!: HTMLElement;
  private sidebarContentEl!: HTMLElement;
  private statusPageCountEl!: HTMLElement;
  private statusWordCountEl!: HTMLElement;
  private statusCharCountEl!: HTMLElement;
  private statusReadingTimeEl!: HTMLElement;
  private statusLanguageEl!: HTMLElement;
  private statusZoomEl!: HTMLElement;
  private statusSaveStateEl!: HTMLElement;
  private startHubModalEl!: HTMLElement;
  private safeImportModalEl!: HTMLElement;
  private recoveryJournalModalEl!: HTMLElement;
  private fileInputEl!: HTMLInputElement;

  constructor(target: HTMLElement) {
    this.container = target;
    this.vault = new VaultManager();
    this.activeDoc = this.vault.getActiveDocument();
    this.boundKeydown = (e: KeyboardEvent) => this.handleWindowKeydown(e);
    this.boundSelectionChange = () => this.ribbonToolbar.syncActiveStates(this.container, this.paperPageEl);

    if (typeof window !== 'undefined' && window.location) {
      const p = new URLSearchParams(window.location.search);
      if (p.get('mode') === 'split') this.viewMode = 'split';
      else if (p.get('mode') === 'preview') this.viewMode = 'preview';
      else if (p.get('mode') === 'pages') this.viewMode = 'pages';
      if (p.get('zen') === 'true') this.zenMode = true;
      if (p.get('tab') === 'toc') this.sidebarTab = 'toc';
    }

    this.mount();
    this.initModules();
    this.bindEvents();

    const canvas = this.query('#medoc-paper-canvas');
    if (canvas && typeof ResizeObserver !== 'undefined') {
      this.paperResize = new ResizeObserver(() => this.applyFitWidth());
      this.paperResize.observe(canvas);
    }

    if (this.zenMode) this.toggleZenMode(true);
    else this.setViewMode(this.viewMode);

    this.toggleSarabunMode(this.sarabunMode);
    this.loadDocumentToPaper(this.activeDoc);
    this.showDocumentStatus();

    if (typeof window !== 'undefined' && window.location) {
      const p = new URLSearchParams(window.location.search);
      if (!p.has('mode') && !p.has('zen') && p.get('hub') !== 'false') this.openStartHub();
    }
  }

  public getActiveDocument(): VaultDocument {
    return this.activeDoc;
  }

  public getVaultManager(): VaultManager {
    return this.vault;
  }

  private query<T extends HTMLElement = HTMLElement>(selector: string): T | null {
    return (
      (this.container.querySelector?.(selector) as T | null) ||
      (typeof document !== 'undefined' ? (document.querySelector?.(selector) as T | null) : null)
    );
  }

  private mount(): void {
    this.container.innerHTML = `
      <div class="medoc-shell" id="medoc-shell" data-view-mode="${this.viewMode}">
        ${renderTopbarAndRibbonHtml({
          activeRibbonTab: this.activeRibbonTab,
          paperMargin: this.paperMargin,
          paperOrientation: this.paperOrientation,
          viewMode: this.viewMode,
          sarabunMode: this.sarabunMode,
          ribbonCompact: false,
          sidebarCollapsed: this.sidebarCollapsed,
        })}
        <input type="file" id="medoc-hidden-file-input" accept=".docx,.md,.markdown,.txt" hidden />
        <div class="medoc-workspace">
          <aside class="medoc-sidebar" id="medoc-sidebar">
            <div class="medoc-sidebar-header">
              <button type="button" id="tab-files">คลังเอกสาร</button>
              <button type="button" id="tab-toc">โครงร่างหัวข้อ</button>
            </div>
            <div class="medoc-sidebar-content" id="medoc-sidebar-content"></div>
          </aside>
          <main class="medoc-editor-pane" id="medoc-editor-pane">
            <div class="medoc-paper-canvas" id="medoc-paper-canvas">
              <div class="medoc-ruler-bar" id="medoc-ruler-bar" aria-hidden="true">
                <div class="medoc-ruler-scale">
                  <span class="ruler-tick ruler-tick-0">0</span><span class="ruler-tick ruler-tick-1">2.54</span>
                  <span class="ruler-tick ruler-tick-2">5</span><span class="ruler-tick ruler-tick-3">10</span>
                  <span class="ruler-tick ruler-tick-4">15</span><span class="ruler-tick ruler-tick-5">18.46</span>
                  <span class="ruler-tick ruler-tick-6">21</span>
                </div>
              </div>
              <div class="medoc-paper-viewport" id="medoc-paper-viewport">
                <div class="medoc-paper-sheet" id="medoc-paper-sheet" data-margin="${this.paperMargin}" data-orientation="${this.paperOrientation}">
                  <div class="medoc-paper-header" contenteditable="true" data-placeholder="ส่วนหัวกระดาษ (ดับเบิลคลิกเพื่อพิมพ์)"></div>
                  <div class="medoc-paper-page" id="medoc-paper-page" contenteditable="true" spellcheck="false" role="textbox" aria-multiline="true" aria-label="เนื้อหาเอกสารหน้ากระดาษ A4"></div>
                  <div class="medoc-paper-footer" contenteditable="true" data-placeholder="ส่วนท้ายกระดาษ (หมายเลขหน้า/ข้อความท้าย)"></div>
                </div>
                <div class="medoc-a4-stack" id="medoc-a4-pages" aria-label="ตัวอย่างหน้ากระดาษ A4" hidden></div>
              </div>
            </div>
            <div class="medoc-markdown-split-pane" id="medoc-markdown-split-pane" hidden>
              <div class="medoc-gutter" id="medoc-gutter">1</div>
              <textarea class="medoc-textarea" id="medoc-textarea" aria-label="Markdown source code" spellcheck="false" placeholder="โค้ด Markdown…"></textarea>
            </div>
          </main>
          <section class="medoc-preview-pane" id="medoc-preview-pane" hidden>
            <div class="medoc-preview-container" id="medoc-preview-container"></div>
          </section>
        </div>
        <footer class="medoc-statusbar" id="medoc-statusbar">
          <div class="medoc-status-left">
            <button type="button" class="medoc-status-control" id="btn-a4-view" aria-controls="medoc-paper-canvas">แยกแผ่น A4</button>
            <div class="medoc-page-navigation" role="group" aria-label="หน้ากระดาษ">
              <button type="button" class="medoc-status-control" id="btn-previous-a4" aria-label="หน้าก่อนหน้า" hidden disabled>‹</button>
              <span class="medoc-status-item" id="status-page-count">A4 · ประมาณ 1 หน้า</span>
              <button type="button" class="medoc-status-control" id="btn-next-a4" aria-label="หน้าถัดไป" hidden disabled>›</button>
            </div>
            <span class="medoc-status-item" id="status-word-count">0 คำ</span>
            <span class="medoc-status-item" id="status-char-count">0 ตัวอักษร</span>
            <span class="medoc-status-item" id="status-reading-time">~0 นาที</span>
          </div>
          <div class="medoc-status-right">
            <span class="medoc-status-item" id="status-language">ไทย (TH)</span>
            <div class="medoc-zoom-control">
              <button type="button" class="medoc-zoom-btn" id="btn-zoom-out" title="ย่อ">-</button>
              <span id="status-zoom">100%</span>
              <button type="button" class="medoc-zoom-btn" id="btn-zoom-in" title="ขยาย">+</button>
            </div>
            <span class="medoc-status-item" id="status-save-state" role="status">ฉบับร่างในแอป</span>
          </div>
        </footer>
        <button class="medoc-zen-exit-pill" id="medoc-zen-exit" title="ออกจากโหมดสมาธิ (Esc)">✕ ออกจากโหมดสมาธิ</button>
        ${renderModalsHtml()}
      </div>
    `;

    this.shellEl = this.query('#medoc-shell')!;
    this.titleInputEl = this.query<HTMLInputElement>('#medoc-doc-title')!;
    this.textareaEl = this.query<HTMLTextAreaElement>('#medoc-textarea')!;
    this.paperPageEl = this.query('#medoc-paper-page')!;
    this.paperSheetEl = this.query('#medoc-paper-sheet')!;
    this.paperPagesEl = this.query('#medoc-a4-pages')!;
    this.paperHeaderEl = this.query('.medoc-paper-header')!;
    this.paperFooterEl = this.query('.medoc-paper-footer')!;
    this.gutterEl = this.query('#medoc-gutter')!;
    this.previewEl = this.query('#medoc-preview-container')!;
    this.previewPaneEl = this.query('#medoc-preview-pane')!;
    this.sidebarEl = this.query('#medoc-sidebar')!;
    this.sidebarContentEl = this.query('#medoc-sidebar-content')!;
    this.statusPageCountEl = this.query('#status-page-count')!;
    this.statusWordCountEl = this.query('#status-word-count')!;
    this.statusCharCountEl = this.query('#status-char-count')!;
    this.statusReadingTimeEl = this.query('#status-reading-time')!;
    this.statusLanguageEl = this.query('#status-language')!;
    this.statusZoomEl = this.query('#status-zoom')!;
    this.statusSaveStateEl = this.query('#status-save-state')!;
    this.startHubModalEl = this.query('#start-hub-modal')!;
    this.safeImportModalEl = this.query('#safe-import-modal')!;
    this.recoveryJournalModalEl = this.query('#recovery-journal-modal')!;
    this.fileInputEl = this.query<HTMLInputElement>('#medoc-hidden-file-input')!;
  }

  private initModules(): void {
    this.sidebarPanel = new SidebarPanel(this.sidebarEl, this.sidebarContentEl);
    this.modalManager = new ModalManager(this.container);
    this.floatingBar = new FloatingContextBar(this.container, this.paperPageEl, {
      onContentChange: () => this.syncPaperToVault(),
      onEditMath: (mathEl, latex) => {
        this.modalManager.openMathModal(latex, (newLatex, renderedHtml) => {
          mathEl.setAttribute('data-latex', newLatex);
          mathEl.innerHTML = renderedHtml;
          this.syncPaperToVault();
        });
      },
    });
    this.findReplaceBar = new FindReplaceBar(this.container, this.paperPageEl, {
      onContentChange: () => this.syncPaperToVault(),
      onClose: () => this.paperPageEl?.focus?.(),
    });
  }

  private bindEvents(): void {
    this.titleInputEl.addEventListener('change', () => {
      this.vault.renameDocument(this.activeDoc.id, this.titleInputEl.value.trim() || 'Untitled.docx');
      this.renderSidebar();
    });
    this.paperPageEl.addEventListener('input', () => this.syncPaperToVault());
    this.paperPageEl.addEventListener('paste', (e: Event) => this.handlePaperPaste(e as ClipboardEvent));
    this.paperPageEl.addEventListener('dragover', (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    });
    this.paperPageEl.addEventListener('drop', (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault();
        void this.handleFileDrop(event);
      }
    });

    const syncHeaderFooter = () => {
      this.statusSaveStateEl.textContent = 'กำลังแก้ไข ●';
      this.vault.updateDocumentHeaderFooter(
        this.activeDoc.id,
        this.paperHeaderEl?.innerHTML || '',
        this.paperFooterEl?.innerHTML || ''
      );
    };
    this.paperHeaderEl?.addEventListener('input', syncHeaderFooter);
    this.paperFooterEl?.addEventListener('input', syncHeaderFooter);

    this.textareaEl.addEventListener('input', () => {
      this.statusSaveStateEl.textContent = 'กำลังแก้ไข ●';
      this.paperPageEl.innerHTML = this.activeDoc.format === 'text'
        ? this.plainTextToHtml(this.textareaEl.value)
        : sanitizeDocumentHtml(this.textareaEl.value);
      this.vault.updateDocumentContent(this.activeDoc.id, this.textareaEl.value);
      this.updateLineNumbers();
      this.updateStatusTelemetry();
    });

    if (typeof window !== 'undefined') window.addEventListener?.('keydown', this.boundKeydown);
    if (typeof document !== 'undefined') document.addEventListener?.('selectionchange', this.boundSelectionChange);

    const tabs = Array.from(this.container.querySelectorAll<HTMLButtonElement>('.medoc-ribbon-tab'));
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => {
        const targetTab = (tab.dataset?.tab || tab.getAttribute?.('data-tab')) as RibbonTabId;
        if (targetTab) {
          this.setRibbonTab(targetTab);
          if (this.ribbonToolbar.isCompact()) this.ribbonToolbar.toggleCompact(this.shellEl, this.query('#btn-ribbon-compact'), false);
        }
      });
      tab.addEventListener('keydown', event => {
        const next = event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
          : event.key === 'ArrowRight' ? (index + 1) % tabs.length
            : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined;
        if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        const target = tabs[next];
        this.setRibbonTab(target.getAttribute('data-tab') as RibbonTabId);
        target.focus();
      });
    });
    this.container.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = (btn.dataset?.view || btn.getAttribute?.('data-view')) as EditorViewMode;
        if (mode) this.setViewMode(mode);
      });
    });
    const fileMenu = this.query<HTMLDetailsElement>('.medoc-file-menu');
    fileMenu?.addEventListener('click', event => {
      if ((event.target as Element).closest?.('.medoc-file-actions button')) {
        const focused = document.activeElement;
        const keepFocus = !focused || focused === document.body || fileMenu.contains(focused);
        fileMenu.open = false;
        if (keepFocus) this.query('#btn-file-menu')?.focus();
      }
    });
    fileMenu?.addEventListener('focusout', event => {
      if (event.relatedTarget && !fileMenu.contains(event.relatedTarget as Node)) fileMenu.open = false;
    });
    this.shellEl.addEventListener('pointerdown', event => {
      if (fileMenu?.open && !fileMenu.contains(event.target as Node)) fileMenu.open = false;
    });

    this.query('#medoc-paper-canvas')?.addEventListener('scroll', () => {
      if (this.viewMode !== 'pages' || this.pageScrollFrame !== null) return;
      this.pageScrollFrame = window.requestAnimationFrame(() => {
        this.pageScrollFrame = null;
        this.updateVisiblePaperPage();
      });
    }, { passive: true });

    this.query<HTMLSelectElement>('#sel-font-family')?.addEventListener('change', e =>
      this.execFormat('fontName', (e.target as HTMLSelectElement).value)
    );
    this.query<HTMLSelectElement>('#sel-font-size')?.addEventListener('change', e =>
      this.applyFontSize((e.target as HTMLSelectElement).value)
    );
    this.query<HTMLInputElement>('#picker-text-color')?.addEventListener('change', e =>
      this.execFormat('foreColor', (e.target as HTMLInputElement).value)
    );
    this.query<HTMLSelectElement>('#sel-line-spacing')?.addEventListener('change', e => {
      if (this.paperPageEl) this.paperPageEl.style.lineHeight = (e.target as HTMLSelectElement).value;
    });
    this.fileInputEl.addEventListener('change', async () => {
      const files = this.fileInputEl.files;
      if (files?.length) await this.openDocumentFile(() => files[0]);
      this.fileInputEl.value = '';
    });
    this.query('#page-numbering-enabled')?.addEventListener('change', () => this.syncPageNumberingInputs());
    this.query('#page-numbering-start')?.addEventListener('input', () => this.showPageNumberingError(false));

    for (const [id, cmd, val] of FORMAT_COMMANDS) {
      this.query(`#${id}`)?.addEventListener('click', () => this.execFormat(cmd, val ?? ''));
    }
    this.bindClickMap({
      'btn-start-hub': () => this.openStartHub(),
      'btn-menu-open': () => this.triggerFilePicker(),
      'btn-menu-save-as': () => void this.saveCurrentDocument(true),
      'btn-menu-export-pdf': () => void this.exportPdf(),
      'btn-menu-print': () => printDocument(),
      'btn-top-save': () => void this.saveCurrentDocument(),
      'btn-top-export-docx': () => void this.exportDocx(),
      'btn-top-pdf': () => void this.exportPdf(),
      'btn-new-doc': () => this.createNewDocument(),
      'btn-toggle-sidebar': () => this.toggleSidebar(),
      'btn-undo': () => this.execFormat('undo'),
      'btn-redo': () => this.execFormat('redo'),
      'btn-find-replace': () => (this.findReplaceBar.isOpen() ? this.findReplaceBar.close() : this.openFindReplace()),
      'btn-ribbon-compact': () => this.ribbonToolbar.toggleCompact(this.shellEl, this.query('#btn-ribbon-compact')),
      'btn-font-grow': () => this.stepPaperFontSize(2),
      'btn-font-shrink': () => this.stepPaperFontSize(-2),
      'btn-align-thai': () => {
        this.execFormat('justifyFull');
        if (this.paperPageEl) {
          this.paperPageEl.style.textAlign = 'justify';
          (this.paperPageEl.style as any).textJustify = 'inter-cluster';
        }
      },
      'btn-tpl-memo': () => this.loadTemplate('memo'),
      'btn-tpl-letter': () => this.loadTemplate('letter'),
      'btn-tpl-meeting': () => this.loadTemplate('meeting'),
      'btn-ins-table': () => this.modalManager.openTableModal((r, c) => this.insertHtmlAtSelection(this.buildTableHtml(r, c))),
      'btn-ins-image': () => this.modalManager.openImageModal((src, alt) => {
        const safeImg = sanitizeDocumentHtml(
          `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width: 100%; height: auto; border-radius: 4px; margin: 12px 0;" />`
        );
        if (!safeImg.includes(' src="')) {
          this.modalManager.showToast('ลิงก์รูปภาพไม่รองรับ กรุณาใช้ https:// หรือไฟล์รูปภาพจากเครื่อง', 'warning');
          return;
        }
        this.insertHtmlAtSelection(`${safeImg}<p><br></p>`);
      }),
      'btn-ins-math': () => this.modalManager.openMathModal('E = mc^2', (l, html) => this.insertHtmlAtSelection(this.buildMathBlockHtml(l, html))),
      'btn-ins-pagebreak': () => this.insertHtmlAtSelection(
        '<div class="medoc-page-break" data-page-break="true" style="page-break-after: always; border-top: 2px dashed #9ca3af; margin: 24px 0; text-align: center; color: #6b7280; font-size: 11px;">[ตัวแบ่งหน้ากระดาษ A4]</div><p><br></p>'
      ),
      'btn-page-numbering': () => this.openPageNumbering(),
      'btn-close-page-numbering': () => this.modalManager.hideDialog(this.query('#page-numbering-modal')),
      'btn-cancel-page-numbering': () => this.modalManager.hideDialog(this.query('#page-numbering-modal')),
      'btn-apply-page-numbering': () => this.applyPageNumbering(),
      'btn-ins-hr': () => this.insertHtmlAtSelection('<hr style="border: none; border-top: 1px solid #d1d5db; margin: 16px 0;" /><p><br></p>'),
      'btn-ins-mermaid': () => this.insertHtmlAtSelection(
        '<div class="mermaid" style="background: #f8fafc; padding: 12px; margin: 12px 0; border: 1px solid #e2e8f0; border-radius: 6px;">flowchart TD\n  A[เริ่มต้น] --> B[ประมวลผล]\n  B --> C[เสร็จสิ้น]</div><p><br></p>'
      ),
      'btn-fmt-code': () => this.insertHtmlAtSelection(
        '<pre style="background: #1e293b; color: #f8fafc; padding: 12px; border-radius: 6px; font-family: monospace;"><code>// รหัสโปรแกรม\nconsole.log("meDocs Studio");</code></pre><p><br></p>'
      ),
      'btn-margin-normal': () => this.setMargin('normal'),
      'btn-margin-narrow': () => this.setMargin('narrow'),
      'btn-margin-wide': () => this.setMargin('wide'),
      'btn-orient-portrait': () => this.setOrientation('portrait'),
      'btn-orient-landscape': () => this.setOrientation('landscape'),
      'btn-ribbon-numerals': () => {
        this.paperPageEl.innerHTML = toggleThaiNumeralsInHtml(this.paperPageEl.innerHTML);
        this.syncPaperToVault();
      },
      'btn-ribbon-sarabun': () => this.toggleSarabunMode(),
      'btn-ribbon-wordbreak': () => {
        this.paperPageEl.innerHTML = applyThaiWordBreaksToHtml(this.paperPageEl.innerHTML);
        this.syncPaperToVault('ตัดคำภาษาไทยแล้ว ●');
        this.modalManager.showToast('ตัดคำภาษาไทยเรียบร้อยแล้ว', 'success');
      },
      'btn-ribbon-recovery': () => this.openRecoveryJournal(),
      'btn-ribbon-backup': () => {
        const backup = this.vault.backupDocument(this.activeDoc.id);
        if (backup) {
          this.renderSidebar();
          this.modalManager.showToast(`สำรองไว้ในคลังแล้ว · ${backup.name}`, 'success');
        }
      },
      'btn-ribbon-zen': () => this.toggleZenMode(),
      'medoc-zen-exit': () => this.toggleZenMode(false),
      'btn-ribbon-sidebar': () => this.toggleSidebar(),
      'btn-zoom-fit': () => { this.fitWidth = true; this.applyFitWidth(); },
      'btn-zoom-75': () => this.setZoom(0.75),
      'btn-zoom-100': () => this.setZoom(1.0),
      'btn-zoom-125': () => this.setZoom(1.25),
      'btn-zoom-150': () => this.setZoom(1.5),
      'btn-zoom-out': () => this.setZoom(this.zoomLevel - 0.1),
      'btn-zoom-in': () => this.setZoom(this.zoomLevel + 0.1),
      'btn-a4-view': () => {
        const editing = this.viewMode === 'pages';
        this.setViewMode(editing ? 'page' : 'pages');
        if (editing) this.paperPageEl.focus();
      },
      'btn-previous-a4': () => this.movePaperPage(-1),
      'btn-next-a4': () => this.movePaperPage(1),
      'btn-export-docx': () => void this.exportDocx(),
      'btn-export-md': () => this.vault.exportMarkdownFile(this.activeDoc),
      'btn-export-print': () => printDocument(),
      'btn-export-pdf': () => void this.exportPdf(),
      'tab-toc': () => { this.sidebarTab = 'toc'; this.renderSidebar(); },
      'tab-files': () => { this.sidebarTab = 'files'; this.renderSidebar(); },
      'hub-recovery': () => this.openRecoveryJournal(),
      'btn-close-hub': () => this.closeStartHub(),
      'btn-hub-cancel': () => this.closeStartHub(),
      'hub-tile-blank': () => { this.closeStartHub(); this.createNewDocument(); },
      'hub-tile-memo': () => { this.closeStartHub(); this.loadTemplate('memo'); },
      'hub-tile-letter': () => { this.closeStartHub(); this.loadTemplate('letter'); },
      'hub-tile-meeting': () => { this.closeStartHub(); this.loadTemplate('meeting'); },
      'hub-tile-open': () => this.triggerFilePicker(),
      'btn-close-import': () => this.closeSafeImport(),
      'btn-import-cancel': () => this.closeSafeImport(),
      'btn-import-confirm': () => void this.executeSafeImport(),
      'btn-close-recovery': () => this.closeRecoveryJournal(),
      'btn-recovery-close': () => this.closeRecoveryJournal(),
    });
  }

  private bindClickMap(handlers: Record<string, () => void>): void {
    for (const [id, fn] of Object.entries(handlers)) {
      this.query(`#${id}`)?.addEventListener('click', fn);
    }
  }

  private handleWindowKeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape' && !this.safeImportModalEl.hidden) {
      e.preventDefault();
      this.closeSafeImport();
      return;
    }
    if (this.modalManager.handleKeydown(e) || e.isComposing) return;
    if (e.key === 'Escape') {
      const fileMenu = this.query<HTMLDetailsElement>('.medoc-file-menu');
      if (fileMenu?.open) {
        e.preventDefault();
        fileMenu.open = false;
        this.query('#btn-file-menu')?.focus();
        return;
      }
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = (e.key || '').toLowerCase();
    const inEditor = typeof HTMLElement !== 'undefined'
      ? e.target instanceof HTMLElement && this.paperSheetEl.contains(e.target)
      : this.paperSheetEl.contains(e.target as any);

    if (mod && !e.altKey && key === 's') { e.preventDefault?.(); if (!e.repeat) void this.saveCurrentDocument(e.shiftKey); }
    else if (mod && !e.altKey && !e.shiftKey && key === 'o') { e.preventDefault?.(); if (!e.repeat) void this.triggerFilePicker(); }
    else if (mod && !e.shiftKey && (e.key === '\\' || e.code === 'Backslash')) { e.preventDefault?.(); this.toggleSidebar(); }
    else if (mod && !e.shiftKey && key === 'f') { e.preventDefault?.(); this.openFindReplace(); }
    else if (mod && !e.shiftKey && key === 'h') {
      e.preventDefault?.();
      this.openFindReplace();
      this.query<HTMLInputElement>('#medoc-replace-input')?.focus?.();
    } else if (mod && e.shiftKey && key === 'z') { e.preventDefault?.(); this.toggleZenMode(); }
    else if (inEditor && mod && !e.shiftKey && key === 'z') { e.preventDefault?.(); this.execFormat('undo'); }
    else if (inEditor && mod && !e.shiftKey && key === 'y') { e.preventDefault?.(); this.execFormat('redo'); }
    else if (inEditor && mod && !e.shiftKey && key === 'b') { e.preventDefault?.(); this.execFormat('bold'); }
    else if (inEditor && mod && !e.shiftKey && key === 'i') { e.preventDefault?.(); this.execFormat('italic'); }
    else if (inEditor && mod && !e.shiftKey && key === 'u') { e.preventDefault?.(); this.execFormat('underline'); }
    else if (e.key === 'Escape') {
      if (this.findReplaceBar.isOpen()) this.findReplaceBar.close();
      else if (this.zenMode) this.toggleZenMode(false);
    }
  }

  private openFindReplace(): void {
    if (this.viewMode !== 'page') this.setViewMode('page');
    this.findReplaceBar.open();
  }

  private handlePaperPaste(e: ClipboardEvent): void {
    const clipboard = e.clipboardData;
    if (!clipboard || typeof clipboard.getData !== 'function') return;
    const rawHtml = clipboard.getData('text/html');
    if (rawHtml) {
      e.preventDefault?.();
      this.insertHtmlAtSelection(sanitizeDocumentHtml(rawHtml));
      return;
    }
    const plain = clipboard.getData('text/plain');
    if (plain) {
      e.preventDefault?.();
      this.insertHtmlAtSelection(escapeHtml(plain).replace(/\r?\n/g, '<br>'));
    }
  }

  private syncPaperToVault(statusLabel = 'กำลังแก้ไข ●'): void {
    const content = this.activeDoc.format === 'text' ? this.paperPageEl.innerText : this.paperPageEl.innerHTML;
    this.statusSaveStateEl.textContent = statusLabel;
    this.vault.updateDocumentContent(this.activeDoc.id, content);
    this.textareaEl.value = content;
    if (this.viewMode === 'pages') this.refreshPaperPages();
    else this.updateStatusTelemetry();
    if (this.sidebarTab === 'toc') this.renderSidebar();
  }

  private applyFontSize(sizePt: string): void {
    this.paperPageEl?.focus?.();
    let applied = false;
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
          const range = sel.getRangeAt(0);
          if (this.paperPageEl.contains?.(range.commonAncestorContainer)) {
            const span = document.createElement('span');
            span.style.fontSize = `${sizePt}pt`;
            span.appendChild(range.extractContents());
            range.insertNode(span);
            sel.removeAllRanges();
            const next = document.createRange();
            next.selectNodeContents(span);
            sel.addRange(next);
            applied = true;
          }
        }
      } catch {
        applied = false;
      }
    }
    if (!applied && this.paperPageEl) this.paperPageEl.style.fontSize = `${sizePt}pt`;
    this.syncPaperToVault();
  }

  private stepPaperFontSize(deltaPx: number): void {
    if (!this.paperPageEl) return;
    let current = parseInt(this.paperPageEl.style.fontSize || '16', 10) || 16;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try { current = parseInt(window.getComputedStyle(this.paperPageEl).fontSize, 10) || current; } catch {}
    }
    this.paperPageEl.style.fontSize = `${Math.max(10, current + deltaPx)}px`;
  }

  private buildTableHtml(rows: number, cols: number): string {
    const th = Array.from({ length: cols }, (_, c) => `<th style="border: 1px solid #d1d5db; padding: 8px;">หัวข้อ ${c + 1}</th>`).join('');
    const body = Array.from({ length: Math.max(1, rows - 1) }, () =>
      `<tr>${Array.from({ length: cols }, () => '<td style="border: 1px solid #d1d5db; padding: 8px;">&nbsp;</td>').join('')}</tr>`
    ).join('');
    return `<table class="medoc-paper-table" style="width: 100%; border-collapse: collapse; margin: 16px 0;"><thead><tr style="background: #f4f6fa;">${th}</tr></thead><tbody>${body}</tbody></table><p><br></p>`;
  }

  private buildMathBlockHtml(latex: string, renderedHtml: string): string {
    return `<div class="medoc-math-display" data-latex="${escapeHtml(latex)}" style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 8px 14px; margin: 12px 0; border-radius: 6px; text-align: center;">${renderedHtml}</div><p><br></p>`;
  }

  public execFormat(command: string, value = ''): void {
    if (typeof document === 'undefined') return;
    this.paperPageEl?.focus?.();
    try { document.execCommand(command, false, value); } catch {}
    this.dispatchInputEvent(this.paperPageEl);
    this.ribbonToolbar.syncActiveStates(this.container, this.paperPageEl);
  }

  public insertHtmlAtSelection(html: string): void {
    this.paperPageEl?.focus?.();
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && this.paperPageEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const el = document.createElement('div');
        el.innerHTML = html;
        const frag = document.createDocumentFragment();
        let node: ChildNode | null;
        let lastNode: ChildNode | null = null;
        while ((node = el.firstChild)) lastNode = frag.appendChild(node);
        range.insertNode(frag);
        if (lastNode) {
          range.setStartAfter(lastNode);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } else {
        this.paperPageEl.innerHTML += html;
      }
    } else {
      this.paperPageEl.innerHTML += html;
    }
    this.dispatchInputEvent(this.paperPageEl);
  }

  public insertTextAtCursor(prefix: string, suffix = '', placeholder = ''): void {
    if (this.textareaEl) {
      const start = this.textareaEl.selectionStart || 0;
      const end = this.textareaEl.selectionEnd || 0;
      const val = this.textareaEl.value || '';
      const selected = val.substring(start, end);
      const insertion = selected ? `${prefix}${selected}${suffix}` : `${prefix}${placeholder}${suffix}`;
      this.textareaEl.value = val.substring(0, start) + insertion + val.substring(end);
      this.textareaEl.selectionStart = this.textareaEl.selectionEnd = start + insertion.length;
      this.dispatchInputEvent(this.textareaEl);
    } else {
      this.insertHtmlAtSelection(`${prefix}${placeholder}${suffix}`);
    }
  }

  private dispatchInputEvent(el: HTMLElement | null): void {
    if (!el) return;
    try { el.dispatchEvent?.({ type: 'input', target: el } as any); }
    catch { try { el.dispatchEvent?.(new Event('input')); } catch {} }
  }

  public setRibbonTab(tabName: RibbonTabId): void {
    this.activeRibbonTab = tabName;
    this.ribbonToolbar.setActiveTab(this.container, tabName);
  }

  public setMargin(margin: PaperMarginMode): void {
    this.applyPaperLayout(margin, this.paperOrientation);
    this.vault.updateDocumentLayout(this.activeDoc.id, { margin });
    this.updateStatusTelemetry();
  }

  public setOrientation(orientation: PaperOrientationMode): void {
    this.applyPaperLayout(this.paperMargin, orientation);
    this.vault.updateDocumentLayout(this.activeDoc.id, { orientation });
    this.updateStatusTelemetry();
  }

  private applyPaperLayout(margin: PaperMarginMode, orientation: PaperOrientationMode): void {
    this.paperMargin = margin;
    this.paperOrientation = orientation;
    if (this.paperSheetEl) {
      this.paperSheetEl.setAttribute('data-margin', margin);
      this.paperSheetEl.setAttribute('data-orientation', orientation);
      if (this.paperSheetEl.dataset) {
        this.paperSheetEl.dataset.margin = margin;
        this.paperSheetEl.dataset.orientation = orientation;
      }
    }
    (['normal', 'narrow', 'wide'] as const).forEach(m => this.query(`#btn-margin-${m}`)?.classList?.toggle('active', m === margin));
    this.query('#btn-orient-portrait')?.classList?.toggle('active', orientation === 'portrait');
    this.query('#btn-orient-landscape')?.classList?.toggle('active', orientation === 'landscape');
    this.updateDynamicPrintPageStyle();
    this.applyFitWidth();
    this.refreshPaperPages();
  }

  private updateDynamicPrintPageStyle(): void {
    if (typeof document === 'undefined' || !document.head) return;
    let styleEl = document.getElementById('medoc-dynamic-print-page') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style') as HTMLStyleElement;
      styleEl.id = 'medoc-dynamic-print-page';
      document.head.appendChild(styleEl);
    }
    const margin = this.viewMode === 'pages' ? '0' : PRINT_MARGIN_MM[this.paperMargin];
    styleEl.textContent = `@page { size: A4 ${this.paperOrientation}; margin: ${margin}; }`;
  }

  private applyFitWidth(): void {
    const width = this.query('#medoc-paper-canvas')?.clientWidth;
    if (!this.fitWidth || !width || (this.viewMode !== 'page' && this.viewMode !== 'pages')) return;
    this.applyZoom(Math.min(1, (width - 48) / (this.paperOrientation === 'landscape' ? 1123 : 794)));
  }

  public setZoom(level: number): void {
    this.fitWidth = false;
    this.applyZoom(level);
  }

  private applyZoom(level: number): void {
    const minimum = this.fitWidth ? 0.25 : 0.5;
    this.zoomLevel = Math.max(minimum, Math.min(2.0, parseFloat(level.toFixed(2))));
    const percent = Math.round(this.zoomLevel * 100);
    this.statusZoomEl.textContent = this.fitWidth ? `พอดี · ${percent}%` : `${percent}%`;
    if (this.paperSheetEl) {
      this.paperSheetEl.style.zoom = String(this.zoomLevel);
      this.paperPagesEl.style.zoom = String(this.zoomLevel);
      const ruler = this.container.querySelector<HTMLElement>('.medoc-ruler-scale');
      if (ruler) ruler.style.zoom = String(this.zoomLevel);
    }
    ['75', '100', '125', '150'].forEach(val =>
      this.query(`#btn-zoom-${val}`)?.classList?.toggle('active', percent === parseInt(val, 10))
    );
    this.updateVisiblePaperPage();
  }

  public toggleSarabunMode(forceState?: boolean): void {
    this.sarabunMode = forceState !== undefined ? forceState : !this.sarabunMode;
    const btn = this.query('#btn-ribbon-sarabun');
    btn?.setAttribute('aria-pressed', String(this.sarabunMode));
    btn?.classList?.toggle('active', this.sarabunMode);
    this.shellEl.classList.toggle('sarabun-mode', this.sarabunMode);
  }

  public setViewMode(mode: EditorViewMode): void {
    if (mode !== 'page') this.findReplaceBar.close(false);
    this.viewMode = mode;
    this.shellEl.setAttribute('data-view-mode', mode);
    this.container.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(btn => {
      const selected = (btn.dataset?.view || btn.getAttribute?.('data-view')) === mode;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
    const paperView = mode === 'page' || mode === 'pages';
    this.query('#medoc-paper-canvas')!.hidden = !paperView;
    this.paperSheetEl.hidden = mode === 'pages';
    this.paperPagesEl.hidden = mode !== 'pages';
    this.query('#btn-previous-a4')!.hidden = mode !== 'pages';
    this.query('#btn-next-a4')!.hidden = mode !== 'pages';
    this.query('#btn-a4-view')!.textContent = mode === 'pages' ? 'แก้ไข A4' : 'แยกแผ่น A4';
    this.query('#medoc-markdown-split-pane')!.hidden = mode !== 'split';
    this.previewPaneEl.hidden = paperView;
    this.updateDynamicPrintPageStyle();
    this.applyFitWidth();
    if (!paperView) this.triggerRender(true);
    if (mode === 'pages') {
      this.setRibbonTab('view');
      if (!this.sidebarCollapsed && window.matchMedia?.('(max-width: 620px)').matches) this.toggleSidebar();
      this.refreshPaperPages();
      if (document.fonts) void loadPaperFonts(document.fonts).then(() => this.refreshPaperPages()).catch(() => {});
    }
    this.updateStatusTelemetry();
  }

  public toggleZenMode(forceState?: boolean): void {
    this.zenMode = forceState !== undefined ? forceState : !this.zenMode;
    this.shellEl.classList.toggle('zen-mode', this.zenMode);
    if (!this.zenMode) this.setViewMode(this.viewMode);
  }

  public toggleSidebar(): void {
    this.sidebarCollapsed = !this.sidebarCollapsed;
    this.sidebarPanel.setCollapsed(this.sidebarCollapsed, this.query('#btn-toggle-sidebar'));
  }

  public createNewDocument(): void {
    const doc = this.vault.createDocument('Untitled.docx', '<h1>Untitled</h1><p>เริ่มพิมพ์เอกสารที่นี่…</p>');
    doc.format = 'docx';
    this.switchDocument(doc);
    this.setViewMode('page');
    this.paperPageEl?.focus?.();
  }

  public async exportDocx(): Promise<void> {
    this.findReplaceBar?.clearHighlights();
    this.vault.flushPersist();
    const html = this.paperPageEl.innerHTML || this.activeDoc.content;
    const headerHtml = this.paperHeaderEl?.innerHTML ?? this.activeDoc.headerHtml ?? '';
    const footerHtml = this.paperFooterEl?.innerHTML ?? this.activeDoc.footerHtml ?? '';
    const bytes = await this.vault.exportDocxFile(this.activeDoc, html, {
      margin: this.paperMargin,
      orientation: this.paperOrientation,
      headerHtml,
      footerHtml,
    });
    if (bytes) this.statusSaveStateEl.textContent = 'บันทึก DOCX แล้ว';
  }

  private getPaperContent(): PaperContent {
    const { fontSize, lineHeight, textAlign } = this.paperPageEl.style;
    return {
      body: sanitizePaperHtmlPreservingMath(this.paperPageEl.innerHTML),
      header: sanitizeDocumentHtml(this.paperHeaderEl.innerHTML),
      footer: sanitizeDocumentHtml(this.paperFooterEl.innerHTML),
      margin: this.paperMargin,
      orientation: this.paperOrientation,
      firstPage: this.activeDoc.firstPage,
      pageNumbering: this.activeDoc.pageNumbering,
      typography: { fontSize, lineHeight, textAlign },
    };
  }

  private openPageNumbering(): void {
    const settings = this.activeDoc.pageNumbering;
    this.query<HTMLInputElement>('#page-numbering-enabled')!.checked = Boolean(settings);
    this.query<HTMLInputElement>('#page-numbering-hide-cover')!.checked = settings?.hideCover ?? false;
    const start = this.query<HTMLInputElement>('#page-numbering-start')!;
    start.value = String(settings?.start ?? 1);
    start.max = String(MAX_PAGE_NUMBER_START);
    this.syncPageNumberingInputs();
    this.modalManager.showDialog(this.query('#page-numbering-modal'));
  }

  private syncPageNumberingInputs(): void {
    const disabled = !this.query<HTMLInputElement>('#page-numbering-enabled')!.checked;
    this.query<HTMLInputElement>('#page-numbering-hide-cover')!.disabled = disabled;
    this.query<HTMLInputElement>('#page-numbering-start')!.disabled = disabled;
    this.showPageNumberingError(false);
  }

  private showPageNumberingError(invalid: boolean): void {
    const start = this.query<HTMLInputElement>('#page-numbering-start')!;
    const error = this.query('#page-numbering-error')!;
    error.hidden = !invalid;
    error.textContent = invalid ? `ใส่เลขจำนวนเต็มตั้งแต่ 1 ถึง ${MAX_PAGE_NUMBER_START}` : '';
    start.setAttribute('aria-invalid', String(invalid));
    start.setAttribute('aria-describedby', invalid ? 'page-numbering-help page-numbering-error' : 'page-numbering-help');
  }

  private applyPageNumbering(): void {
    const enabled = this.query<HTMLInputElement>('#page-numbering-enabled')!.checked;
    const start = this.query<HTMLInputElement>('#page-numbering-start')!;
    if (enabled && !isPageNumberStart(start.valueAsNumber)) {
      this.showPageNumberingError(true);
      start.focus();
      return;
    }
    const hideCover = this.query<HTMLInputElement>('#page-numbering-hide-cover')!.checked;
    this.vault.updateDocumentPageNumbering(this.activeDoc.id, enabled ? { start: start.valueAsNumber, hideCover } : null);
    this.modalManager.hideDialog(this.query('#page-numbering-modal'));
    this.showDocumentStatus();
    this.refreshPaperPages();
  }

  private refreshPaperPages(watchImages = true): void {
    if (this.viewMode !== 'pages') return;
    renderPaperPages(this.paperPagesEl, this.getPaperContent());
    if (watchImages) watchPaperImages(this.paperPagesEl, () => this.refreshPaperPages(false));
    this.updateStatusTelemetry();
  }

  private paperReadingTop(canvas: HTMLElement): number {
    const ruler = this.query('#medoc-ruler-bar');
    const top = canvas.getBoundingClientRect().top;
    return Math.max(top, ruler?.getBoundingClientRect().bottom ?? top) + 24;
  }

  private updateVisiblePaperPage(): void {
    if (this.viewMode !== 'pages') return;
    const canvas = this.query('#medoc-paper-canvas')!;
    const pages = this.paperPagesEl.children;
    const last = Math.max(0, pages.length - 1);
    const readingTop = this.paperReadingTop(canvas);
    const maxScroll = canvas.scrollHeight - canvas.clientHeight;
    let index = 0;
    if (maxScroll > 0 && canvas.scrollTop >= maxScroll - 2) {
      index = last;
    } else {
      while (index < last && pages[index + 1].getBoundingClientRect().top <= readingTop + 2) index++;
    }
    this.showPaperPage(index);
  }

  private showPaperPage(index: number): void {
    const count = this.paperPagesEl.childElementCount || 1;
    this.visiblePageIndex = index;
    const label = `หน้า ${index + 1} จาก ${count}`;
    if (this.statusPageCountEl.textContent !== label) this.statusPageCountEl.textContent = label;
    this.query<HTMLButtonElement>('#btn-previous-a4')!.disabled = index === 0;
    this.query<HTMLButtonElement>('#btn-next-a4')!.disabled = index >= count - 1;
  }

  private movePaperPage(delta: number): void {
    const index = this.visiblePageIndex + delta;
    const page = this.paperPagesEl.children[index];
    if (this.viewMode !== 'pages' || !page) return;
    const canvas = this.query('#medoc-paper-canvas')!;
    canvas.scrollTop += page.getBoundingClientRect().top - this.paperReadingTop(canvas);
    this.showPaperPage(index);
  }

  public async exportPdf(): Promise<void> {
    if (this.pdfInProgress) return;
    this.pdfInProgress = true;
    const buttons = ['#btn-top-pdf', '#btn-export-pdf', '#btn-menu-export-pdf']
      .map(id => this.query<HTMLButtonElement>(id)).filter((button): button is HTMLButtonElement => Boolean(button));
    const labels = buttons.map(button => button.querySelector('span'));
    const previousLabels = labels.map(label => label?.textContent);
    buttons.forEach(button => {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
    });
    labels.forEach(label => { if (label) label.textContent = 'กำลังสร้าง PDF…'; });
    try {
      const name = this.activeDoc.name.replace(/\.[^.]+$/, '');
      const content = this.getPaperContent();
      const { exportPaperPdf } = await import('../engines/PaperPdf.js');
      const bytes = await exportPaperPdf(this.shellEl, name, content);
      const fileName = `${name}.pdf`;
      if (isDesktop()) {
        const result = await this.vault.saveToNativeDisk(fileName, bytes);
        if (result.status === 'cancelled') return;
        if (result.status === 'failed') throw new Error('Unable to save PDF');
      } else {
        downloadFile(fileName, new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
      }
      this.modalManager.showToast('ส่งออก PDF แล้ว', 'success');
    } catch {
      this.modalManager.showToast('ส่งออก PDF ไม่สำเร็จ ลองใหม่หรือใช้คำสั่งพิมพ์', 'warning');
    } finally {
      buttons.forEach(button => {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      });
      labels.forEach((label, index) => { if (label) label.textContent = previousLabels[index] ?? 'ส่งออก PDF'; });
      this.pdfInProgress = false;
    }
  }

  public async saveCurrentDocument(saveAs = false): Promise<void> {
    if (this.saveInProgress) return;
    this.findReplaceBar?.clearHighlights();
    const doc = this.activeDoc;
    const desktop = isDesktop();
    const paperHtml = this.paperPageEl.innerHTML;
    const format = doc.format ?? 'markdown';
    const isUneditedLoadedPaper =
      this.loadedPaperState?.docId === doc.id &&
      this.loadedPaperState.sourceContent === doc.content &&
      paperHtml === this.loadedPaperState.normalizedHtml;
    const unchangedMarkdown = !desktop && format === 'markdown' && !doc.content.trimStart().startsWith('<')
      && (isUneditedLoadedPaper || paperHtml === this.markdownToInitialHtml(doc.content));
    let content = this.viewMode === 'split' ? this.textareaEl.value : unchangedMarkdown ? doc.content : paperHtml;
    if (format === 'text' && this.viewMode !== 'split') {
      content = (isUneditedLoadedPaper || paperHtml === this.plainTextToHtml(doc.content))
        ? doc.content
        : this.paperPageEl.innerText;
    }
    if (doc.content !== content) this.vault.updateDocumentContent(doc.id, content);
    const headerHtml = this.paperHeaderEl?.innerHTML ?? doc.headerHtml ?? '';
    const footerHtml = this.paperFooterEl?.innerHTML ?? doc.footerHtml ?? '';
    if ((doc.headerHtml ?? '') !== headerHtml || (doc.footerHtml ?? '') !== footerHtml) {
      this.vault.updateDocumentHeaderFooter(doc.id, headerHtml, footerHtml);
    }
    this.vault.flushPersist();
    const isDocx = format === 'docx';
    const name = doc.name;
    const margin = doc.margin ?? this.paperMargin;
    const orientation = doc.orientation ?? this.paperOrientation;
    const { firstPage, pageNumbering } = doc;
    const isPlainText = format === 'text';
    const getData = () => isDocx
      ? exportHtmlToDocx(content, { title: name, margin, orientation, headerHtml, footerHtml, firstPage, pageNumbering })
      : Promise.resolve(content);
    const getBlob = async () => {
      const data = await getData();
      const type = isDocx ? DOCX_MIME : isPlainText ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8';
      return new Blob([typeof data === 'string' ? data : new Uint8Array(data)], { type });
    };
    const unchanged = () => doc.content === content && doc.name === name
      && (doc.headerHtml ?? '') === headerHtml && (doc.footerHtml ?? '') === footerHtml
      && (doc.margin ?? margin) === margin && (doc.orientation ?? orientation) === orientation
      && doc.firstPage === firstPage && doc.pageNumbering === pageNumbering;
    this.saveInProgress = true;
    this.statusSaveStateEl.textContent = 'กำลังบันทึก…';
    let status = 'บันทึกไม่สำเร็จ';
    try {
      if (desktop) {
        const fileName = isDocx && !doc.path && !name.startsWith('Untitled')
          ? name.replace(/\.docx$/i, ' - copy.docx')
          : name;
        const result = await this.vault.saveToNativeDisk(fileName, await getData(), saveAs ? undefined : doc.path);
        if (result.status === 'cancelled') {
          status = doc.isDirty ? 'ยังไม่ได้บันทึก' : 'ยกเลิกการบันทึก';
          return;
        }
        if (result.status === 'failed') return;
        doc.path = result.path;
      } else {
        const existing = saveAs ? undefined : this.vault.getBrowserFile(doc.id);
        const handle = existing ?? (supportsFilePicker('save') ? await pickSaveDestination(name, format) : undefined);
        if (!handle) {
          const ext = isDocx ? '.docx' : isPlainText ? '.txt' : '.md';
          const fileName = !isDocx && !isPlainText && /\.markdown$/i.test(name) ? name : name.replace(/\.[^.]+$/, '') + ext;
          downloadFile(fileName, await getBlob());
          status = unchanged() ? 'ส่งไฟล์ให้เบราว์เซอร์ดาวน์โหลดแล้ว' : 'มีการแก้ไข';
          this.modalManager.showToast('ส่งไฟล์ให้เบราว์เซอร์ดาวน์โหลดแล้ว', 'success');
          return;
        }
        await writeBrowserFile(handle, getBlob);
        this.vault.setBrowserFile(doc.id, handle);
      }
      if (unchanged()) this.vault.markSaved(doc.id);
      else this.vault.persist();
      status = unchanged() ? 'บันทึกแล้ว' : 'มีการแก้ไข';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        status = doc.isDirty ? 'ยังไม่ได้บันทึก' : 'ยกเลิกการบันทึก';
      } else if (!desktop) {
        this.modalManager.showToast('บันทึกไฟล์ไม่สำเร็จ ลองเลือกตำแหน่งใหม่ด้วยบันทึกเป็น', 'warning');
      }
    } finally {
      this.saveInProgress = false;
      if (this.activeDoc.id === doc.id) this.statusSaveStateEl.textContent = status;
    }
  }

  public loadTemplate(type: 'memo' | 'letter' | 'meeting'): void {
    const doc = this.vault.createDocumentFromTemplate(type);
    doc.content = this.markdownToInitialHtml(doc.content);
    doc.format = 'docx';
    doc.name = doc.name.replace(/\.md$/, '.docx');
    this.switchDocument(doc);
    this.toggleSarabunMode(true);
    this.setViewMode('page');
    this.paperPageEl?.focus?.();
  }

  public async triggerFilePicker(): Promise<void> {
    if (!supportsFilePicker('open')) {
      this.fileInputEl.click();
      return;
    }
    await this.openDocumentFile(async () => {
      const handle = await pickDocument();
      return handle ? { file: await handle.getFile(), handle } : undefined;
    });
  }

  public async openDocumentFile(
    load: () => File | { file: File; handle: WritableFileHandle } | undefined
      | Promise<File | { file: File; handle: WritableFileHandle } | undefined>,
  ): Promise<void> {
    if (this.importInProgress || !this.safeImportModalEl.hidden) return;
    this.importInProgress = true;
    try {
      const source = await load();
      if (!source) return;
      const entry = source instanceof File ? { file: source } : source;
      if (!isDocumentFile(entry.file.name)) {
        this.modalManager.showToast('เปิดได้เฉพาะไฟล์ DOCX, Markdown และ TXT', 'warning');
        return;
      }
      await this.handleFileSelected(entry.file);
      this.pendingImport = entry;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.modalManager.showToast('เปิดเอกสารไม่สำเร็จ โปรดตรวจรูปแบบไฟล์แล้วลองอีกครั้ง', 'warning');
      }
    } finally {
      this.importInProgress = false;
    }
  }

  private async handleFileDrop(event: DragEvent): Promise<void> {
    if (this.modalManager.hasOpenModal()) return;
    const files = event.dataTransfer?.files;
    if (files?.length !== 1) {
      this.modalManager.showToast('วางไฟล์ทีละหนึ่งไฟล์', 'info');
      return;
    }
    const file = files[0];
    if (isDocumentFile(file.name)) {
      await this.openDocumentFile(() => file);
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      this.modalManager.showToast('ใช้ไฟล์ DOCX, Markdown, TXT หรือรูป PNG, JPEG, WebP', 'warning');
      return;
    }
    if (this.activeDoc.format === 'text') {
      this.modalManager.showToast('ไฟล์ TXT เก็บได้เฉพาะข้อความ', 'info');
      return;
    }
    const doc = this.activeDoc;
    const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
    const fallbackRange = position ? undefined : document.caretRangeFromPoint?.(event.clientX, event.clientY);
    const node = position?.offsetNode ?? fallbackRange?.startContainer;
    const offset = position?.offset ?? fallbackRange?.startOffset ?? 0;
    try {
      const src = await readImageDataUrl(file);
      if (this.activeDoc !== doc || this.modalManager.hasOpenModal()) return;
      this.paperPageEl.focus?.();
      const selection = typeof window.getSelection === 'function' ? window.getSelection() : null;
      if (selection && node && this.paperPageEl.contains(node) && typeof document.createRange === 'function') {
        const range = document.createRange();
        const textNodeType = typeof Node !== 'undefined' ? Node.TEXT_NODE : 3;
        const maxOffset = node.nodeType === textNodeType ? node.textContent?.length ?? 0 : node.childNodes.length;
        range.setStart(node, Math.min(offset, maxOffset));
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        selection?.collapse(this.paperPageEl, this.paperPageEl.childNodes.length);
      }
      this.insertHtmlAtSelection(sanitizeDocumentHtml(`<img src="${src}" alt="${escapeHtml(file.name)}"><p><br></p>`));
    } catch {
      this.modalManager.showToast('แทรกรูปภาพไม่สำเร็จ', 'warning');
    }
  }

  private async handleFileSelected(file: File): Promise<void> {
    const nameEl = this.query('#import-file-name');
    const sizeEl = this.query('#import-file-size');
    const prevEl = this.query('#import-file-preview');
    const warning = this.query('#import-format-warning');

    if (nameEl) nameEl.textContent = file.name;
    if (warning) warning.hidden = !file.name.toLowerCase().endsWith('.docx');
    if (sizeEl) sizeEl.textContent = `${(file.size / 1024).toFixed(1)} KB`;

    if (file.name.toLowerCase().endsWith('.docx')) {
      const parsed = await parseDocxPackage(await file.arrayBuffer());
      if (prevEl) prevEl.innerHTML = parsed.html.slice(0, 500) + '…';
    } else if (prevEl) {
      prevEl.textContent = (await file.text()).slice(0, 500) + '…';
    }

    this.importFromHub = !this.startHubModalEl.hidden;
    this.closeStartHub();
    this.closeRecoveryJournal();
    this.modalManager.showDialog(this.safeImportModalEl);
  }

  private async executeSafeImport(): Promise<void> {
    if (!this.pendingImport || this.importInProgress) return;
    const { file, handle } = this.pendingImport;
    this.importInProgress = true;
    try {
      const chkBackup = this.query<HTMLInputElement>('#chk-import-backup');
      if (chkBackup?.checked && this.activeDoc.content.trim()) this.vault.backupDocument(this.activeDoc.id);
      const imported = await this.vault.importFile(file, handle);
      this.switchDocument(imported);
      this.importFromHub = false;
      this.closeSafeImport();
      this.paperPageEl?.focus?.();
    } catch {
      const preview = this.query('#import-file-preview');
      if (preview) preview.textContent = 'เปิดเอกสารไม่สำเร็จ โปรดตรวจว่าไฟล์เปิดได้ในโปรแกรมเดิม';
    } finally {
      this.importInProgress = false;
    }
  }

  public closeSafeImport(): void {
    this.pendingImport = null;
    const returnToHub = this.importFromHub && !this.safeImportModalEl.hidden;
    this.importFromHub = false;
    this.modalManager.hideDialog(this.safeImportModalEl);
    if (returnToHub) this.openStartHub();
  }

  public openStartHub(): void {
    const recovery = this.query('#hub-recovery');
    if (recovery) recovery.hidden = this.vault.getAllRecoverySnapshots().length === 0;
    const recentsList = this.query('#hub-recents-list');
    if (recentsList) {
      recentsList.innerHTML = this.vault.getRecentDocuments(6).map(doc => `
        <div class="medoc-recent-item" data-doc-id="${escapeHtml(doc.id)}">
          <div style="min-width: 0; flex: 1;">
            <div class="medoc-recent-name">${escapeHtml(doc.name)}</div>
            <div class="medoc-recent-meta">${new Date(doc.lastModified).toLocaleString('th-TH')} · ${doc.format === 'docx' ? 'Word DOCX' : doc.format === 'text' ? 'TXT' : 'Markdown'}</div>
          </div>
          <button type="button" class="medoc-btn medoc-btn-sm" style="font-size: 11px; padding: 2px 8px;">เปิด</button>
        </div>
      `).join('');
      recentsList.querySelectorAll('.medoc-recent-item').forEach(item => {
        item.addEventListener('click', () => {
          const docId = (item as HTMLElement).dataset?.docId || item.getAttribute?.('data-doc-id') || '';
          const doc = docId ? this.vault.selectDocument(docId) : null;
          if (doc) { this.switchDocument(doc); this.closeStartHub(); }
        });
      });
    }
    this.closeSafeImport();
    this.closeRecoveryJournal();
    this.modalManager.showDialog(this.startHubModalEl);
  }

  public closeStartHub(): void {
    this.modalManager.hideDialog(this.startHubModalEl);
  }

  public openRecoveryJournal(): void {
    const listEl = this.query('#recovery-journal-list');
    if (listEl) {
      const snapshots = this.vault.getAllRecoverySnapshots();
      if (snapshots.length === 0) {
        listEl.innerHTML = '<p class="medoc-empty">ไม่พบประวัติการกู้คืนที่บันทึกไว้ในเครื่อง</p>';
      } else {
        listEl.innerHTML = snapshots.map(s => {
          const reasonLabel = s.reason === 'autosave' ? 'บันทึกอัตโนมัติ' : s.reason === 'pre-import' ? 'ก่อนนำเข้า' : 'สำรองด้วยตนเอง';
          const cleanText = s.content.replace(/<[^>]+>/g, ' ').slice(0, 100);
          return `
            <div class="medoc-recent-item" style="display: flex; justify-content: space-between; align-items: center; padding: 10px;">
              <div style="min-width: 0; flex: 1;">
                <div style="font-weight: 600; font-size: 13px;">${escapeHtml(s.name)} <span style="font-size: 11px; background: var(--medoc-accent-dim); color: var(--medoc-accent); padding: 1px 6px; border-radius: 4px;">${reasonLabel}</span></div>
                <div style="font-size: 11px; color: var(--medoc-text-muted);">${new Date(s.timestamp).toLocaleString('th-TH')}</div>
                <div style="font-size: 12px; color: var(--medoc-text-sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px;">${escapeHtml(cleanText)}</div>
              </div>
              <button type="button" class="medoc-btn medoc-btn-restore" data-doc-id="${escapeHtml(s.docId)}" style="font-size: 12px; margin-left: 12px;">กู้คืน</button>
            </div>
          `;
        }).join('');
        listEl.querySelectorAll('.medoc-btn-restore').forEach(btn => {
          btn.addEventListener('click', () => {
            const docId = (btn as HTMLElement).dataset?.docId || btn.getAttribute?.('data-doc-id') || '';
            if (docId && this.vault.restoreFromRecovery(docId)) {
              this.switchDocument(this.vault.getActiveDocument());
              this.closeRecoveryJournal();
            }
          });
        });
      }
    }
    this.closeSafeImport();
    this.closeStartHub();
    this.modalManager.showDialog(this.recoveryJournalModalEl);
  }

  public closeRecoveryJournal(): void {
    this.modalManager.hideDialog(this.recoveryJournalModalEl);
  }

  private loadDocumentToPaper(doc: VaultDocument): void {
    this.titleInputEl.value = doc.name;
    const trimmed = doc.content.trim();
    const isHtml = trimmed.startsWith('<') || doc.format === 'docx';
    const rendered = isHtml
      ? (doc.format === 'docx' ? doc.content : sanitizePaperHtmlPreservingMath(doc.content))
      : this.markdownToInitialHtml(doc.content);
    this.paperPageEl.innerHTML = doc.format === 'text' ? this.plainTextToHtml(doc.content) : rendered;
    this.loadedPaperState = {
      docId: doc.id,
      sourceContent: doc.content,
      normalizedHtml: this.paperPageEl.innerHTML,
    };
    this.textareaEl.value = doc.content;
    if (this.paperHeaderEl) this.paperHeaderEl.innerHTML = doc.headerHtml || '';
    if (this.paperFooterEl) this.paperFooterEl.innerHTML = doc.footerHtml || '';
    this.applyPaperLayout(doc.margin || 'normal', doc.orientation || 'portrait');
    this.updateStatusTelemetry();
    this.updateLineNumbers();
    this.renderSidebar();
  }

  private switchDocument(doc: VaultDocument): void {
    this.vault.flushPersist();
    if (doc.id !== this.activeDoc.id) this.query('#medoc-paper-canvas')!.scrollTop = 0;
    this.activeDoc = doc;
    this.loadDocumentToPaper(doc);
    this.showDocumentStatus();
  }

  private showDocumentStatus(): void {
    const doc = this.activeDoc;
    const hasFile = isDesktop() ? doc.path : this.vault.getBrowserFile(doc.id);
    this.statusSaveStateEl.textContent = doc.isDirty ? 'มีการแก้ไข' : hasFile ? 'บันทึกแล้ว' : 'ฉบับร่างในแอป';
  }

  private plainTextToHtml(text: string): string {
    return `<div style="white-space: pre-wrap">${escapeHtml(text.replace(/\r\n?/g, '\n'))}</div>`;
  }

  private markdownToInitialHtml(md: string): string {
    return renderMarkdownToPaperHtml(md);
  }

  public calculateA4PageCount(): number {
    if (this.viewMode === 'pages') return this.paperPagesEl.childElementCount || 1;
    const marginPx = this.paperMargin === 'narrow' ? 48 : this.paperMargin === 'wide' ? 144 : 96;
    const totalHeight = this.paperOrientation === 'landscape' ? 794 : 1123;
    const printableHeight = Math.max(300, totalHeight - marginPx * 2);
    const contentHeight = this.paperPageEl?.scrollHeight || 0;
    let pageBreakCount = 0;
    if (this.paperPageEl) {
      const breaksByClass = this.paperPageEl.querySelectorAll?.('.medoc-page-break')?.length || 0;
      const breaksByAttr = this.paperPageEl.querySelectorAll?.('[data-page-break]')?.length || 0;
      pageBreakCount = Math.max(breaksByClass, breaksByAttr);
      if (pageBreakCount === 0 && this.paperPageEl.innerHTML) {
        pageBreakCount = this.paperPageEl.innerHTML.match(/medoc-page-break/g)?.length || 0;
      }
    }
    return Math.max(1, Math.ceil(contentHeight / printableHeight)) + pageBreakCount;
  }

  private updateStatusTelemetry(): void {
    const text = this.paperPageEl.textContent || '';
    const stats = computeDocumentStats(text);
    if (this.viewMode === 'pages') this.updateVisiblePaperPage();
    else this.statusPageCountEl.textContent = this.viewMode === 'page' ? `A4 · ประมาณ ${this.calculateA4PageCount()} หน้า` : 'A4';
    this.statusWordCountEl.textContent = `${stats.words.toLocaleString()} คำ`;
    this.statusCharCountEl.textContent = `${stats.characters.toLocaleString()} ตัวอักษร`;
    this.statusReadingTimeEl.textContent = `~${stats.readingTimeMinutes} นาที`;
    this.statusLanguageEl.textContent = hasThaiOrNonWinAnsi(text) ? 'ไทย (TH)' : 'English (EN)';
  }

  private updateLineNumbers(): void {
    const lines = this.textareaEl.value.split('\n').length;
    this.gutterEl.textContent = Array.from({ length: lines }, (_, i) => `${i + 1}\n`).join('');
  }

  private triggerRender(immediate = false): void {
    if (immediate) { void this.executeRender(); return; }
    if (this.renderDebounceTimer) clearTimeout(this.renderDebounceTimer);
    this.renderDebounceTimer = setTimeout(() => { void this.executeRender(); }, 40);
  }

  private async executeRender(): Promise<void> {
    if (typeof document === 'undefined') return;
    const html = await renderMarkdown(this.textareaEl.value);
    this.previewEl.innerHTML = html || '<p class="medoc-empty">การแสดงผลเอกสารจะปรากฏที่นี่</p>';
    this.renderSidebar();
  }

  private renderSidebar(): void {
    this.sidebarPanel?.render({
      tab: this.sidebarTab,
      documents: this.vault.getDocuments(),
      activeDocId: this.activeDoc.id,
      paperPageEl: this.paperPageEl,
      onSelectDoc: docId => {
        const selected = this.vault.selectDocument(docId);
        if (selected) this.switchDocument(selected);
      },
      onDeleteDoc: docId => {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('ยืนยันการลบเอกสารนี้จาก meDocs?')) return;
        this.vault.deleteDocument(docId);
        this.switchDocument(this.vault.getActiveDocument());
      },
    });
  }

  public destroy(): void {
    this.vault.flushPersist();
    this.paperResize?.disconnect();
    if (this.pageScrollFrame !== null) window.cancelAnimationFrame(this.pageScrollFrame);
    if (this.renderDebounceTimer) { clearTimeout(this.renderDebounceTimer); this.renderDebounceTimer = null; }
    if (typeof window !== 'undefined') window.removeEventListener?.('keydown', this.boundKeydown);
    if (typeof document !== 'undefined') {
      document.removeEventListener?.('selectionchange', this.boundSelectionChange);
      const printStyle = document.head ? document.getElementById('medoc-dynamic-print-page') : null;
      printStyle?.parentNode?.removeChild?.(printStyle);
    }
    this.floatingBar?.destroy();
    this.findReplaceBar?.destroy();
    this.sidebarPanel?.destroy();
    this.modalManager?.destroy();
  }
}
