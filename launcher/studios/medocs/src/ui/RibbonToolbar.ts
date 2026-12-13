/**
 * @file RibbonToolbar.ts
 * Two-tier topbar + 5-tab ribbon HTML renderer and active-format state syncer.
 */

import { icon } from './Icons.js';

export type RibbonTabId = 'home' | 'insert' | 'layout' | 'review' | 'view';
export type PaperMarginMode = 'normal' | 'narrow' | 'wide';
export type PaperOrientationMode = 'portrait' | 'landscape';
export type EditorViewMode = 'page' | 'pages' | 'split' | 'preview';

const RIBBON_TABS: ReadonlyArray<[RibbonTabId, string]> = [
  ['home', 'จัดรูปแบบ'], ['insert', 'แทรก'], ['layout', 'จัดหน้า'], ['review', 'ตรวจทาน'], ['view', 'มุมมอง'],
];

export interface RibbonToolbarState {
  activeRibbonTab: RibbonTabId;
  paperMargin: PaperMarginMode;
  paperOrientation: PaperOrientationMode;
  viewMode: EditorViewMode;
  sarabunMode?: boolean;
  ribbonCompact?: boolean;
  sidebarCollapsed?: boolean;
}

export function renderTopbarAndRibbonHtml(state: RibbonToolbarState): string {
  const {
    activeRibbonTab,
    paperMargin,
    paperOrientation,
    viewMode,
    sarabunMode = true,
    ribbonCompact = false,
    sidebarCollapsed = false,
  } = state;

  return `
    <!-- Top App Header -->
    <header class="medoc-topbar" id="medoc-topbar">
      <div class="medoc-brand">
        <button type="button" class="medoc-btn medoc-btn-icon" id="btn-toggle-sidebar" aria-controls="medoc-sidebar" aria-expanded="${String(!sidebarCollapsed)}" title="เปิด/ปิด แถบข้าง (Ctrl+\\)">${icon('sidebar', 18)}</button>
        <button type="button" class="medoc-btn" id="btn-start-hub" title="หน้าเริ่มต้น meDocs (Start Hub)">${icon('start-hub', 16)}<span>เริ่มต้น</span></button>
        <input type="text" class="medoc-doc-title-input" id="medoc-doc-title" aria-label="ชื่อเอกสาร" spellcheck="false" />
      </div>
      <div class="medoc-header-actions">
        <button type="button" class="medoc-btn medoc-btn-icon" id="btn-undo" title="เลิกทำ (Ctrl+Z)">${icon('undo', 16)}</button>
        <button type="button" class="medoc-btn medoc-btn-icon" id="btn-redo" title="ทำซ้ำ (Ctrl+Y)">${icon('redo', 16)}</button>
        <button type="button" class="medoc-btn medoc-btn-icon" id="btn-find-replace" title="ค้นหาและแทนที่ (Ctrl+F)">${icon('find', 16)}</button>
        <span class="medoc-header-divider" aria-hidden="true"></span>
        <button type="button" class="medoc-btn" id="btn-top-save" title="บันทึกเอกสาร (Ctrl+S)">${icon('save', 16)}<span>บันทึก</span></button>
        <details class="medoc-file-menu">
          <summary class="medoc-btn" id="btn-file-menu">${icon('folder', 16)}<span>ไฟล์</span>${icon('chevron-down', 14)}</summary>
          <div class="medoc-file-actions">
            <button type="button" class="medoc-btn" id="btn-menu-open" aria-keyshortcuts="Control+O Meta+O" title="เปิดไฟล์ (Ctrl+O)">${icon('open', 16)}<span>เปิดไฟล์</span></button>
            <button type="button" class="medoc-btn" id="btn-menu-save-as" aria-keyshortcuts="Control+Shift+S Meta+Shift+S" title="บันทึกเป็น (Ctrl+Shift+S)">${icon('save-as', 16)}<span>บันทึกเป็น…</span></button>
            <button type="button" class="medoc-btn" id="btn-top-export-docx">${icon('docx', 16)}<span>ส่งออก Word</span></button>
            <button type="button" class="medoc-btn" id="btn-menu-export-pdf">${icon('print', 16)}<span>ส่งออก PDF</span></button>
            <button type="button" class="medoc-btn" id="btn-menu-print">${icon('print', 16)}<span>พิมพ์เอกสาร</span></button>
          </div>
        </details>
        <button type="button" class="medoc-btn medoc-btn-primary" id="btn-top-pdf" title="ส่งออก PDF ฝังฟอนต์ไทย">${icon('print', 16)}<span>ส่งออก PDF</span></button>
        <button type="button" class="medoc-btn" id="btn-new-doc" title="สร้างเอกสารใหม่">${icon('new-doc', 16)}<span>เอกสารใหม่</span></button>
      </div>
    </header>

    <!-- Modern Two-Tier Ribbon Toolbar -->
    <nav class="medoc-ribbon" aria-label="แถบเครื่องมือหลัก">
      <div class="medoc-ribbon-nav">
        <div class="medoc-ribbon-tabs" role="tablist" aria-label="หมวดเครื่องมือ">
          ${RIBBON_TABS.map(([id, label]) => `
            <button type="button" class="medoc-ribbon-tab ${activeRibbonTab === id ? 'active' : ''}" id="ribbon-tab-${id}" data-tab="${id}" role="tab" aria-controls="panel-${id}" aria-selected="${activeRibbonTab === id}" tabindex="${activeRibbonTab === id ? 0 : -1}">${label}</button>
          `).join('')}
        </div>
        <button type="button" class="medoc-ribbon-compact-toggle" id="btn-ribbon-compact" aria-controls="medoc-ribbon-panels" aria-expanded="${!ribbonCompact}" title="ย่อหรือขยายแถบเครื่องมือ">${icon(ribbonCompact ? 'chevron-down' : 'chevron-up', 16)}</button>
      </div>

      <div class="medoc-ribbon-panels" id="medoc-ribbon-panels">
        <!-- Home Panel -->
        <div class="medoc-ribbon-panel ${activeRibbonTab === 'home' ? 'active' : ''}" id="panel-home" role="tabpanel" aria-labelledby="ribbon-tab-home">
          <!-- Font & Typography Group -->
          <div class="medoc-ribbon-group">
            <div class="medoc-tool-stack">
              <div class="medoc-tool-row">
                <select id="sel-font-family" class="medoc-select" title="แบบอักษร (Font)">
                  <option value="TH Sarabun New" selected>TH Sarabun New</option>
                  <option value="Angsana New">Angsana New</option>
                  <option value="Cordia New">Cordia New</option>
                  <option value="Sarabun">Sarabun</option>
                  <option value="Inter">Inter (Sans)</option>
                  <option value="Times New Roman">Times New Roman</option>
                </select>
                <select id="sel-font-size" class="medoc-select" title="ขนาดอักษร (Size)">
                  <option value="14">14 pt</option>
                  <option value="16" selected>16 pt (ราชการ)</option>
                  <option value="18">18 pt</option>
                  <option value="20">20 pt</option>
                  <option value="24">24 pt</option>
                  <option value="28">28 pt</option>
                </select>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-font-grow" title="ขยายขนาดอักษร">${icon('font-grow', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-font-shrink" title="ลดขนาดอักษร">${icon('font-shrink', 16)}</button>
              </div>
              <div class="medoc-tool-row">
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-bold" aria-pressed="false" title="ตัวหนา (Ctrl+B)">${icon('bold', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-italic" aria-pressed="false" title="ตัวเอียง (Ctrl+I)">${icon('italic', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-underline" aria-pressed="false" title="ขีดเส้นใต้ (Ctrl+U)">${icon('underline', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-strike" aria-pressed="false" title="ขีดฆ่า">${icon('strike', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-sub" aria-pressed="false" title="ตัวห้อย">${icon('sub', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-sup" aria-pressed="false" title="ตัวยก">${icon('sup', 16)}</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-h1" aria-pressed="false" title="หัวข้อหลัก H1">H1</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-h2" aria-pressed="false" title="หัวข้อย่อย H2">H2</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-h3" aria-pressed="false" title="หัวข้อย่อย H3">H3</button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-quote" aria-pressed="false" title="อ้างอิง Blockquote">${icon('quote', 16)}</button>
                <input type="color" id="picker-text-color" value="#0F172A" title="สีตัวอักษร" aria-label="สีตัวอักษร" />
              </div>
            </div>
            <div class="medoc-ribbon-group-title">แบบอักษร</div>
          </div>

          <!-- Paragraph & Alignment Group -->
          <div class="medoc-ribbon-group">
            <div class="medoc-tool-stack">
              <div class="medoc-tool-row">
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-align-left" aria-pressed="false" title="จัดชิดซ้าย">${icon('align-left', 16)}<span>ซ้าย</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-align-center" aria-pressed="false" title="จัดกึ่งกลาง">${icon('align-center', 16)}<span>กลาง</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-align-right" aria-pressed="false" title="จัดชิดขวา">${icon('align-right', 16)}<span>ขวา</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-align-justify" aria-pressed="false" title="ชิดขอบสองข้าง (Justify)">${icon('align-justify', 16)}<span>สองข้าง</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-align-thai" aria-pressed="false" title="กระจายแบบไทย (Thai Distributed)">${icon('align-thai', 16)}<span>กระจายไทย</span></button>
              </div>
              <div class="medoc-tool-row">
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-ul" aria-pressed="false" title="รายการหัวข้อย่อย">${icon('list-ul', 16)}<span>รายการ</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-fmt-ol" aria-pressed="false" title="รายการตัวเลข">${icon('list-ol', 16)}<span>เลขข้อ</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-indent-less" title="ลดระยะเยื้อง">${icon('outdent', 16)}<span>เยื้องออก</span></button>
                <button type="button" class="medoc-ribbon-btn-sm" id="btn-indent-more" title="เพิ่มระยะเยื้อง">${icon('indent', 16)}<span>เยื้องเข้า</span></button>
                <select id="sel-line-spacing" class="medoc-select" title="ระยะบรรทัด">
                  <option value="1.0">1.0</option>
                  <option value="1.15">1.15</option>
                  <option value="1.5">1.5</option>
                  <option value="1.7" selected>1.7 (ไทย)</option>
                  <option value="2.0">2.0</option>
                </select>
              </div>
            </div>
            <div class="medoc-ribbon-group-title">ย่อหน้า &amp; การจัดแนว</div>
          </div>

          <!-- Official Thai Templates Group -->
          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-tpl-memo">${icon('template-memo', 16)}<span>บันทึกข้อความ</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-tpl-letter">${icon('template-letter', 16)}<span>หนังสือภายนอก</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-tpl-meeting">${icon('template-meeting', 16)}<span>รายงานประชุม</span></button>
            </div>
            <div class="medoc-ribbon-group-title">แม่แบบราชการ</div>
          </div>
        </div>

        <!-- Insert Panel -->
        <div class="medoc-ribbon-panel ${activeRibbonTab === 'insert' ? 'active' : ''}" id="panel-insert" role="tabpanel" aria-labelledby="ribbon-tab-insert">
          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-ins-table">${icon('table', 16)}<span>แทรกตาราง</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ins-image">${icon('image', 16)}<span>รูปภาพ</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ins-pagebreak">${icon('pagebreak', 16)}<span>ตัวแบ่งหน้า</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-page-numbering" aria-haspopup="dialog">${icon('numerals', 16)}<span>เลขหน้า DOCX</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ins-hr">${icon('hr', 16)}<span>เส้นคั่นหน้า</span></button>
            </div>
            <div class="medoc-ribbon-group-title">ตาราง &amp; หน้ากระดาษ</div>
          </div>

          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-ins-math">${icon('math', 16)}<span>สมการ KaTeX</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ins-mermaid">${icon('mermaid', 16)}<span>แผนภาพ Mermaid</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-fmt-code">${icon('code', 16)}<span>บล็อกโค้ด</span></button>
            </div>
            <div class="medoc-ribbon-group-title">องค์ประกอบเทคนิค</div>
          </div>
        </div>

        <!-- Layout Panel -->
        <div class="medoc-ribbon-panel ${activeRibbonTab === 'layout' ? 'active' : ''}" id="panel-layout" role="tabpanel" aria-labelledby="ribbon-tab-layout">
          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn ${paperMargin === 'normal' ? 'active' : ''}" id="btn-margin-normal">${icon('margins', 16)}<span>ปกติ (2.54 ซม.)</span></button>
              <button type="button" class="medoc-ribbon-btn ${paperMargin === 'narrow' ? 'active' : ''}" id="btn-margin-narrow">${icon('margins', 16)}<span>แคบ (1.27 ซม.)</span></button>
              <button type="button" class="medoc-ribbon-btn ${paperMargin === 'wide' ? 'active' : ''}" id="btn-margin-wide">${icon('margins', 16)}<span>กว้าง (3.81 ซม.)</span></button>
            </div>
            <div class="medoc-ribbon-group-title">ระยะขอบกระดาษ</div>
          </div>

          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn ${paperOrientation === 'portrait' ? 'active' : ''}" id="btn-orient-portrait">${icon('portrait', 16)}<span>แนวตั้ง</span></button>
              <button type="button" class="medoc-ribbon-btn ${paperOrientation === 'landscape' ? 'active' : ''}" id="btn-orient-landscape">${icon('landscape', 16)}<span>แนวนอน</span></button>
              <button type="button" class="medoc-ribbon-btn active" id="btn-size-a4"><span>A4 (210×297 mm)</span></button>
            </div>
            <div class="medoc-ribbon-group-title">การวางแนว &amp; ขนาด</div>
          </div>

          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn ${viewMode === 'page' ? 'active' : ''}" data-view="page">${icon('view-page', 16)}<span>แก้ไข A4</span></button>
              <button type="button" class="medoc-ribbon-btn ${viewMode === 'pages' ? 'active' : ''}" data-view="pages">${icon('view-preview', 16)}<span>แยกแผ่น A4</span></button>
              <button type="button" class="medoc-ribbon-btn ${viewMode === 'split' ? 'active' : ''}" data-view="split">${icon('view-split', 16)}<span>แยกโค้ด Markdown</span></button>
              <button type="button" class="medoc-ribbon-btn ${viewMode === 'preview' ? 'active' : ''}" data-view="preview">${icon('view-preview', 16)}<span>ผลลัพธ์เต็มหน้า</span></button>
            </div>
            <div class="medoc-ribbon-group-title">โหมดการแสดงผล</div>
          </div>
        </div>

        <!-- Review Panel -->
        <div class="medoc-ribbon-panel ${activeRibbonTab === 'review' ? 'active' : ''}" id="panel-review" role="tabpanel" aria-labelledby="ribbon-tab-review">
          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-ribbon-numerals" title="แปลงเลขอารบิก ⇄ เลขไทย (๐-๙)">${icon('numerals', 16)}<span>๑๒๓ ⇄ 123</span></button>
              <button type="button" class="medoc-ribbon-btn ${sarabunMode ? 'active' : ''}" id="btn-ribbon-sarabun" aria-pressed="${String(sarabunMode)}" title="สลับแบบอักษร TH Sarabun New 16pt">${icon('sarabun', 16)}<span>สารบรรณราชการ</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ribbon-wordbreak" title="ตัดคำภาษาไทยอัตโนมัติ (Intl.Segmenter)">${icon('wordbreak', 16)}<span>ตัดคำภาษาไทย</span></button>
            </div>
            <div class="medoc-ribbon-group-title">ภาษาไทย &amp; งานสารบรรณ</div>
          </div>

          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-ribbon-recovery" title="เปิดคลังประวัติการกู้คืน">${icon('history', 16)}<span>ประวัติกู้คืน</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ribbon-backup" title="สร้างสำเนาเอกสารในคลัง meDocs">${icon('backup', 16)}<span>สำรองลงคลัง</span></button>
            </div>
            <div class="medoc-ribbon-group-title">ความปลอดภัย &amp; การกู้คืน</div>
          </div>
        </div>

        <!-- View Panel -->
        <div class="medoc-ribbon-panel ${activeRibbonTab === 'view' ? 'active' : ''}" id="panel-view" role="tabpanel" aria-labelledby="ribbon-tab-view">
          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-ribbon-zen" title="โหมดโฟกัสเต็มจอ (Ctrl+Shift+Z)">${icon('zen', 16)}<span>โหมดสมาธิ</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-ribbon-sidebar">${icon('sidebar', 16)}<span>โครงร่าง &amp; คลังไฟล์</span></button>
            </div>
            <div class="medoc-ribbon-group-title">สมาธิ &amp; โครงสร้าง</div>
          </div>

          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-zoom-fit">${icon('zoom', 16)}<span>พอดีความกว้าง</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-zoom-75">75%</button>
              <button type="button" class="medoc-ribbon-btn active" id="btn-zoom-100">100%</button>
              <button type="button" class="medoc-ribbon-btn" id="btn-zoom-125">125%</button>
              <button type="button" class="medoc-ribbon-btn" id="btn-zoom-150">150%</button>
            </div>
            <div class="medoc-ribbon-group-title">ระดับการซูม</div>
          </div>

          <div class="medoc-ribbon-group">
            <div class="medoc-ribbon-group-items">
              <button type="button" class="medoc-ribbon-btn" id="btn-export-docx">${icon('docx', 16)}<span>บันทึกเป็น DOCX</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-export-md">${icon('md', 16)}<span>Markdown (.md)</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-export-pdf">${icon('print', 16)}<span>ส่งออก PDF ฝังฟอนต์ไทย</span></button>
              <button type="button" class="medoc-ribbon-btn" id="btn-export-print">${icon('print', 16)}<span>พิมพ์</span></button>
            </div>
            <div class="medoc-ribbon-group-title">ส่งออกไฟล์</div>
          </div>
        </div>
      </div>
    </nav>
  `;
}

export class RibbonToolbar {
  private compact = false;

  public setActiveTab(container: HTMLElement, tabName: RibbonTabId): void {
    const tabs = container.querySelectorAll?.('.medoc-ribbon-tab') ?? [];
    tabs.forEach((tab: any) => {
      const isSelected = (tab.dataset?.tab || tab.getAttribute?.('data-tab')) === tabName;
      tab.classList?.toggle?.('active', isSelected);
      tab.setAttribute?.('aria-selected', String(isSelected));
      tab.setAttribute?.('tabindex', isSelected ? '0' : '-1');
    });

    const panels = container.querySelectorAll?.('.medoc-ribbon-panel') ?? [];
    panels.forEach((panel: any) => {
      panel.classList?.toggle?.('active', panel.id === `panel-${tabName}`);
    });
  }

  public toggleCompact(
    shellEl: HTMLElement | null,
    toggleBtn: HTMLElement | null,
    forceState?: boolean
  ): boolean {
    this.compact = forceState !== undefined ? forceState : !this.compact;
    shellEl?.classList?.toggle?.('ribbon-compact', this.compact);
    if (toggleBtn) {
      toggleBtn.setAttribute?.('aria-expanded', String(!this.compact));
      toggleBtn.innerHTML = icon(this.compact ? 'chevron-down' : 'chevron-up', 16);
    }
    return this.compact;
  }

  public isCompact(): boolean {
    return this.compact;
  }

  public syncActiveStates(container: HTMLElement, paperPageEl: HTMLElement | null): void {
    if (!container || typeof document === 'undefined') return;

    const commandMap: Record<string, string> = {
      'btn-fmt-bold': 'bold',
      'btn-fmt-italic': 'italic',
      'btn-fmt-underline': 'underline',
      'btn-fmt-strike': 'strikeThrough',
      'btn-fmt-sub': 'subscript',
      'btn-fmt-sup': 'superscript',
      'btn-align-left': 'justifyLeft',
      'btn-align-center': 'justifyCenter',
      'btn-align-right': 'justifyRight',
      'btn-align-justify': 'justifyFull',
      'btn-fmt-ul': 'insertUnorderedList',
      'btn-fmt-ol': 'insertOrderedList',
    };

    const hasQueryCommandState = typeof document.queryCommandState === 'function';
    for (const [btnId, cmd] of Object.entries(commandMap)) {
      const btn = container.querySelector?.(`#${btnId}`) as HTMLElement | null;
      if (!btn) continue;
      let active = false;
      if (hasQueryCommandState) {
        try {
          active = Boolean(document.queryCommandState(cmd));
        } catch {
          active = false;
        }
      }
      this.setPressed(btn, active);
    }

    // Heading & Blockquote state from current selection inside paperPageEl
    let activeBlock = '';
    if (
      paperPageEl &&
      typeof window !== 'undefined' &&
      typeof window.getSelection === 'function'
    ) {
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          let node: Node | null = sel.anchorNode;
          if (node && typeof paperPageEl.contains === 'function' && paperPageEl.contains(node)) {
            while (node && node !== paperPageEl) {
              const tag = (node as HTMLElement).tagName?.toUpperCase?.();
              if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'BLOCKQUOTE') {
                activeBlock = tag;
                break;
              }
              node = node.parentNode;
            }
          }
        }
      } catch {
        activeBlock = '';
      }
    }

    this.setPressed(container.querySelector?.('#btn-fmt-h1') as HTMLElement | null, activeBlock === 'H1');
    this.setPressed(container.querySelector?.('#btn-fmt-h2') as HTMLElement | null, activeBlock === 'H2');
    this.setPressed(container.querySelector?.('#btn-fmt-h3') as HTMLElement | null, activeBlock === 'H3');
    this.setPressed(container.querySelector?.('#btn-fmt-quote') as HTMLElement | null, activeBlock === 'BLOCKQUOTE');
  }

  private setPressed(btn: HTMLElement | null, active: boolean): void {
    if (!btn) return;
    btn.classList?.toggle?.('active', active);
    btn.setAttribute?.('aria-pressed', String(active));
  }
}
