import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setupMockDom, MockElement } from '../../../packages/studio-shell/tests/mock-dom.js';
import { WriterApp } from '../src/components/WriterApp.js';
import { exportHtmlToDocx, parseDocxPackage } from '../src/engines/DocxEngine.js';

describe('meDoc Studio — WYSIWYG A4 Paper & Native DOCX Integration', () => {
  let originalDoc: any;
  let originalWin: any;
  let container: any;
  let currentApp: WriterApp | null = null;

  beforeEach(() => {
    originalDoc = (globalThis as any).document;
    originalWin = (globalThis as any).window;
    setupMockDom();
    container = (globalThis as any).document.createElement('div');
    container.id = 'app';
    (globalThis as any).document.body.appendChild(container);
    currentApp = null;
  });

  afterEach(() => {
    if (currentApp) {
      currentApp.destroy();
      currentApp = null;
    }
    (globalThis as any).document = originalDoc;
    (globalThis as any).window = originalWin;
  });

  it('renders authentic A4 paper viewport with ruler and contenteditable surface', () => {
    currentApp = new WriterApp(container);

    const paperCanvas = container.querySelector('#medoc-paper-canvas');
    expect(paperCanvas).not.toBeNull();

    const ruler = container.querySelector('#medoc-ruler-bar');
    expect(ruler).not.toBeNull();

    const paperSheet = container.querySelector('#medoc-paper-sheet');
    expect(paperSheet).not.toBeNull();
    expect(paperSheet?.getAttribute('data-margin') || paperSheet?.dataset?.margin).toBe('normal');
    expect(paperSheet?.getAttribute('data-orientation') || paperSheet?.dataset?.orientation).toBe('portrait');

    const paperPage = container.querySelector('#medoc-paper-page');
    expect(paperPage).not.toBeNull();
    expect(paperPage?.getAttribute('contenteditable')).toBe('true');
  });

  it('executes formatting commands on the paper page without raw markdown syntax', () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    expect(paperPage).not.toBeNull();

    paperPage.innerHTML = '<p>ข้อความทดสอบสารบรรณ</p>';
    currentApp.execFormat('bold');
    currentApp.execFormat('justifyFull');

    expect(paperPage.innerHTML).toContain('ข้อความทดสอบสารบรรณ');
  });

  it('switches paper margins (normal, narrow, wide) and updates dataset attributes', () => {
    currentApp = new WriterApp(container);
    const paperSheet = container.querySelector('#medoc-paper-sheet') as HTMLElement;

    currentApp.setMargin('narrow');
    expect(paperSheet.getAttribute('data-margin') || paperSheet.dataset?.margin).toBe('narrow');

    currentApp.setMargin('wide');
    expect(paperSheet.getAttribute('data-margin') || paperSheet.dataset?.margin).toBe('wide');

    currentApp.setMargin('normal');
    expect(paperSheet.getAttribute('data-margin') || paperSheet.dataset?.margin).toBe('normal');
  });

  it('switches paper orientation (portrait, landscape) accurately', () => {
    currentApp = new WriterApp(container);
    const paperSheet = container.querySelector('#medoc-paper-sheet') as HTMLElement;

    currentApp.setOrientation('landscape');
    expect(paperSheet.getAttribute('data-orientation') || paperSheet.dataset?.orientation).toBe('landscape');

    currentApp.setOrientation('portrait');
    expect(paperSheet.getAttribute('data-orientation') || paperSheet.dataset?.orientation).toBe('portrait');
  });

  it('creates new DOCX document and saves content into Vault with docx format', () => {
    currentApp = new WriterApp(container);
    currentApp.createNewDocument();

    const activeDoc = currentApp.getActiveDocument();
    expect(activeDoc.name).toContain('.docx');
    expect(activeDoc.format).toBe('docx');

    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML = '<h1>บันทึกข้อความราชการ</h1><p>เนื้อหาทดสอบระบบ OpenXML</p>';
    paperPage.dispatchEvent({ type: 'input', target: paperPage } as any);

    expect(activeDoc.content).toContain('บันทึกข้อความราชการ');
  });

  it('exports active document to native DOCX bytes via exportDocx', async () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML = '<h1>รายงานการประชุม</h1><p>ทดสอบการส่งออกไฟล์ DOCX ภาษาไทย</p>';

    await currentApp.exportDocx();
    const vault = currentApp.getVaultManager();
    const bytes = await vault.exportDocxFile(currentApp.getActiveDocument(), paperPage.innerHTML);

    expect(bytes).toBeDefined();
    expect(bytes![0]).toBe(0x50);
    expect(bytes![1]).toBe(0x4b);
  });

  it('calculates dynamic A4 page counts and updates status telemetry', () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    const pageStatus = container.querySelector('#status-page-count') as HTMLElement;

    expect(currentApp.calculateA4PageCount()).toBeGreaterThanOrEqual(1);
    expect(pageStatus.textContent).toContain('A4');
    expect(pageStatus.textContent).toContain('1 หน้า');

    // Add explicit page breaks
    paperPage.innerHTML = '<p>หน้า 1</p><div class="medoc-page-break" data-page-break="true"></div><p>หน้า 2</p>';
    paperPage.dispatchEvent({ type: 'input', target: paperPage } as any);

    expect(currentApp.calculateA4PageCount()).toBeGreaterThanOrEqual(2);
    expect(pageStatus.textContent).toContain('2 หน้า');
  });

  it('executes Thai word breaker via ribbon review button', () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML = '<p>สถาปัตยกรรมดิจิทัลภาครัฐ</p>';

    const btnWordBreak = container.querySelector('#btn-ribbon-wordbreak') as HTMLButtonElement;
    expect(btnWordBreak).not.toBeNull();
    btnWordBreak.click();

    expect(paperPage.innerHTML).toContain('\u200B');
  });

  it('renders H3 and Blockquote ribbon buttons on the home panel', () => {
    currentApp = new WriterApp(container);
    const btnH3 = container.querySelector('#btn-fmt-h3');
    const btnQuote = container.querySelector('#btn-fmt-quote');

    expect(btnH3).not.toBeNull();
    expect(btnQuote).not.toBeNull();
  });

  it('toggles Thai numerals via #btn-ribbon-numerals while preserving HTML tags and inline styles', () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML = '<p style="border: 1px">ปี 2569 มีทั้งหมด 10 หน้า</p>';

    const btnNumerals = container.querySelector('#btn-ribbon-numerals') as HTMLButtonElement;
    expect(btnNumerals).not.toBeNull();
    btnNumerals.click();

    expect(paperPage.innerHTML).toContain('style="border: 1px"');
    expect(paperPage.innerHTML).toContain('๒๕๖๙');
    expect(paperPage.innerHTML).toContain('๑๐');
    expect(paperPage.innerHTML).not.toContain('๑px');

    btnNumerals.click();
    expect(paperPage.innerHTML).toContain('style="border: 1px"');
    expect(paperPage.innerHTML).toContain('2569');
    expect(paperPage.innerHTML).toContain('10');
  });

  it('creates new document with .docx extension (never .docx.md)', () => {
    currentApp = new WriterApp(container);
    currentApp.createNewDocument();

    const doc = currentApp.getActiveDocument();
    expect(doc.name.endsWith('.docx')).toBe(true);
    expect(doc.name.endsWith('.docx.md')).toBe(false);
    expect(doc.format).toBe('docx');
  });

  it('persists headerHtml and footerHtml in Vault and preserves them across switchDocument and exportDocx', async () => {
    currentApp = new WriterApp(container);
    const firstDoc = currentApp.getActiveDocument();
    const headerEl = container.querySelector('.medoc-paper-header') as HTMLElement;
    const footerEl = container.querySelector('.medoc-paper-footer') as HTMLElement;
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;

    headerEl.innerHTML = '<p>ส่วนหัวเอกสารราชการ</p>';
    headerEl.dispatchEvent({ type: 'input', target: headerEl } as any);
    footerEl.innerHTML = '<p>หน้า 1 จาก 1</p>';
    footerEl.dispatchEvent({ type: 'input', target: footerEl } as any);
    paperPage.innerHTML = '<p>เนื้อหาหลัก</p>';
    paperPage.dispatchEvent({ type: 'input', target: paperPage } as any);

    expect(firstDoc.headerHtml).toContain('ส่วนหัวเอกสารราชการ');
    expect(firstDoc.footerHtml).toContain('หน้า 1 จาก 1');

    // Switch to a new document, verify header/footer reset
    currentApp.createNewDocument();
    expect(currentApp.getActiveDocument().id).not.toBe(firstDoc.id);
    expect(headerEl.innerHTML).toBe('');
    expect(footerEl.innerHTML).toBe('');

    // Switch back to the first document via sidebar click
    const firstItem = Array.from(container.querySelectorAll('.medoc-doc-list-item')).find(
      (el: any) => (el.dataset?.docId || el.getAttribute?.('data-doc-id')) === firstDoc.id
    ) as HTMLElement | undefined;
    expect(firstItem).toBeDefined();
    firstItem!.click();

    expect(currentApp.getActiveDocument().id).toBe(firstDoc.id);
    expect(headerEl.innerHTML).toContain('ส่วนหัวเอกสารราชการ');
    expect(footerEl.innerHTML).toContain('หน้า 1 จาก 1');

    // Export DOCX and verify header1.xml / footer1.xml round-trip
    await currentApp.exportDocx();
    const bytes = await currentApp.getVaultManager().exportDocxFile(firstDoc, paperPage.innerHTML);
    expect(bytes).not.toBeNull();
    const parsed = await parseDocxPackage(bytes!);
    expect(parsed.headerHtml).toContain('ส่วนหัวเอกสารราชการ');
    expect(parsed.footerHtml).toContain('หน้า 1 จาก 1');
  });

  it('renders TOC outline and scrolls/highlights heading on click in SidebarPanel', () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML = '<h1>บทนำ</h1><p>ย่อหน้า</p><h2>วัตถุประสงค์</h2>';
    paperPage.dispatchEvent({ type: 'input', target: paperPage } as any);

    const tabToc = container.querySelector('#tab-toc') as HTMLButtonElement;
    tabToc.click();

    const tocItems = container.querySelectorAll('.medoc-toc-item');
    expect(tocItems.length).toBe(2);
    expect(tocItems[0].textContent).toBe('บทนำ');
    expect(tocItems[1].textContent).toBe('วัตถุประสงค์');

    const targetH2 = paperPage.querySelector('h2') as any;
    const scrollSpy = vi.fn();
    targetH2.scrollIntoView = scrollSpy;

    tocItems[1].click();
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(targetH2.classList.contains('medoc-toc-highlight')).toBe(true);
  });

  it('opens FindReplaceBar, finds matches, and replaces text safely without breaking HTML tags', () => {
    // Augment mock DOM with minimal DOM Text node / Fragment / replaceChild / normalize support
    const doc = (globalThis as any).document;
    const origCreateTextNode = doc.createTextNode;
    const origCreateFragment = doc.createDocumentFragment;
    const proto = MockElement.prototype as any;
    const origNodeType = Object.getOwnPropertyDescriptor(proto, 'nodeType');
    const origChildNodes = Object.getOwnPropertyDescriptor(proto, 'childNodes');
    const origReplaceChild = proto.replaceChild;
    const origNormalize = proto.normalize;
    const origInnerHtml = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
    const origOuterHtml = Object.getOwnPropertyDescriptor(proto, 'outerHTML');

    const createTextNode = (val: string) => ({
      nodeType: 3,
      nodeValue: val,
      parentNode: null as any,
      get textContent() { return this.nodeValue; },
      set textContent(v: string) { this.nodeValue = v; },
    });

    const syncNodes = (el: any, nodes: any[]) => {
      el._domNodes = nodes;
      el.children = nodes.filter(n => n.nodeType === 1);
      nodes.forEach(n => { n.parentNode = el; });
    };

    try {
      doc.createTextNode = createTextNode;
      doc.createDocumentFragment = () => ({
        nodeType: 11,
        children: [] as any[],
        appendChild(child: any) {
          this.children.push(child);
          return child;
        },
      });
      Object.defineProperty(proto, 'nodeType', { configurable: true, get() { return 1; } });
      Object.defineProperty(proto, 'childNodes', {
        configurable: true,
        get() { return this._domNodes || this.children; },
      });
      proto.replaceChild = function (newChild: any, oldChild: any) {
        const list = this._domNodes ? [...this._domNodes] : [...this.children];
        const idx = list.indexOf(oldChild);
        if (idx === -1) return oldChild;
        const incoming = newChild.nodeType === 11 ? newChild.children : [newChild];
        list.splice(idx, 1, ...incoming);
        syncNodes(this, list);
        return oldChild;
      };
      proto.normalize = function () {
        const list = this._domNodes || this.children;
        const merged: any[] = [];
        for (const node of list) {
          if (node.nodeType === 1) {
            node.normalize?.();
            merged.push(node);
          } else if (node.nodeType === 3) {
            const prev = merged[merged.length - 1];
            if (prev && prev.nodeType === 3) prev.nodeValue += node.nodeValue;
            else if (node.nodeValue.length > 0) merged.push(node);
          }
        }
        syncNodes(this, merged);
      };
      Object.defineProperty(proto, 'innerHTML', {
        configurable: true,
        get() {
          if (this._domNodes) {
            return this._domNodes.map((n: any) => (n.nodeType === 3 ? n.nodeValue : n.outerHTML)).join('');
          }
          return origInnerHtml!.get!.call(this);
        },
        set(val: string) {
          this._domNodes = undefined;
          origInnerHtml!.set!.call(this, val);
        },
      });
      Object.defineProperty(proto, 'outerHTML', {
        configurable: true,
        get() {
          if (this._domNodes) {
            const attrs: string[] = [];
            if (this.id) attrs.push(`id="${this.id}"`);
            if (this.className) attrs.push(`class="${this.className}"`);
            for (const [k, v] of this.attributes.entries()) {
              if (k !== 'id' && k !== 'class') attrs.push(`${k}="${v}"`);
            }
            const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';
            const tag = this.tagName.toLowerCase();
            return `<${tag}${attrStr}>${this.innerHTML}</${tag}>`;
          }
          return origOuterHtml!.get!.call(this);
        },
      });

      currentApp = new WriterApp(container);
      const paperPage = container.querySelector('#medoc-paper-page') as any;

      const p = doc.createElement('p');
      p.className = 'keep';
      const strong = doc.createElement('strong');
      syncNodes(strong, [createTextNode('สำคัญ')]);
      syncNodes(p, [
        createTextNode('ข้อความทดสอบ '),
        strong,
        createTextNode(' และทดสอบอีกครั้ง'),
      ]);
      syncNodes(paperPage, [p]);

      const btnFind = container.querySelector('#btn-find-replace') as HTMLButtonElement;
      const findBar = container.querySelector('#medoc-find-bar') as HTMLElement;
      expect(findBar.hidden).toBe(true);

      btnFind.click();
      expect(findBar.hidden).toBe(false);

      const findInput = container.querySelector('#medoc-find-input') as HTMLInputElement;
      const replaceInput = container.querySelector('#medoc-replace-input') as HTMLInputElement;
      const countEl = container.querySelector('#medoc-find-count') as HTMLElement;

      findInput.value = 'ทดสอบ';
      findInput.dispatchEvent({ type: 'input', target: findInput } as any);
      expect(countEl.textContent).toBe('1/2');
      expect(paperPage.querySelectorAll('mark').length).toBe(2);

      replaceInput.value = 'จริง';
      const btnReplaceAll = container.querySelector('#btn-find-replace-all') as HTMLButtonElement;
      btnReplaceAll.click();

      expect(paperPage.innerHTML).toBe('<p class="keep">ข้อความจริง <strong>สำคัญ</strong> และจริงอีกครั้ง</p>');
      expect(countEl.textContent).toBe('0/0');
    } finally {
      doc.createTextNode = origCreateTextNode;
      doc.createDocumentFragment = origCreateFragment;
      if (origNodeType) Object.defineProperty(proto, 'nodeType', origNodeType);
      else delete proto.nodeType;
      if (origChildNodes) Object.defineProperty(proto, 'childNodes', origChildNodes);
      else delete proto.childNodes;
      if (origReplaceChild) proto.replaceChild = origReplaceChild;
      else delete proto.replaceChild;
      if (origNormalize) proto.normalize = origNormalize;
      else delete proto.normalize;
      if (origInnerHtml) Object.defineProperty(proto, 'innerHTML', origInnerHtml);
      if (origOuterHtml) Object.defineProperty(proto, 'outerHTML', origOuterHtml);
    }
  });

  it('binds FloatingContextBar to <table>, <img>, and .medoc-math-display', () => {
    currentApp = new WriterApp(container);
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML =
      '<table><tbody><tr><td>ข้อมูล</td></tr></tbody></table>' +
      '<img src="https://example.com/photo.png" alt="รูปทดสอบ" />' +
      '<div class="medoc-math-display" data-latex="E=mc^2"><span>E=mc^2</span></div>';

    const floatingBar = container.querySelector('#medoc-floating-bar') as HTMLElement;
    expect(floatingBar).not.toBeNull();
    expect(floatingBar.hidden).toBe(true);

    const td = paperPage.querySelector('td') as HTMLElement;
    td.click();
    expect(floatingBar.hidden).toBe(false);
    expect(floatingBar.querySelector('[data-act="add-row"]')).not.toBeNull();

    const img = paperPage.querySelector('img') as HTMLElement;
    img.click();
    expect(floatingBar.hidden).toBe(false);
    expect(floatingBar.querySelector('[data-w="50%"]')).not.toBeNull();

    const mathEl = paperPage.querySelector('.medoc-math-display') as HTMLElement;
    mathEl.click();
    expect(floatingBar.hidden).toBe(false);
    expect(floatingBar.querySelector('[data-act="edit-math"]')).not.toBeNull();
  });

  it('wires font-size fallback, paste sanitization, Ctrl+\\ sidebar toggle, Ctrl+F, and compact ribbon', () => {
    currentApp = new WriterApp(container);
    currentApp.closeStartHub();
    const shell = container.querySelector('#medoc-shell') as HTMLElement;
    const sidebar = container.querySelector('#medoc-sidebar') as HTMLElement;
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    const findBar = container.querySelector('#medoc-find-bar') as HTMLElement;

    // #sel-font-size fallback updates paperPageEl.style.fontSize & vault
    const selSize = container.querySelector('#sel-font-size') as HTMLSelectElement;
    selSize.value = '20';
    selSize.dispatchEvent({ type: 'change', target: selSize } as any);
    expect(paperPage.style.fontSize).toBe('20pt');

    // paste event sanitizes unsafe HTML before insertion
    paperPage.innerHTML = '';
    paperPage.dispatchEvent({
      type: 'paste',
      target: paperPage,
      preventDefault: () => {},
      clipboardData: {
        getData: (mime: string) =>
          mime === 'text/html' ? '<script>alert(1)</script><p onclick="evil()">ข้อความวางปลอดภัย</p>' : '',
      },
    } as any);
    expect(paperPage.innerHTML).toContain('ข้อความวางปลอดภัย');
    expect(paperPage.innerHTML).not.toContain('<script');
    expect(paperPage.innerHTML).not.toContain('onclick');

    // Ctrl+\ toggles sidebar
    (globalThis as any).window.dispatchEvent({
      type: 'keydown',
      key: '\\',
      code: 'Backslash',
      ctrlKey: true,
      shiftKey: false,
      preventDefault: () => {},
    });
    expect(sidebar.classList.contains('collapsed')).toBe(true);

    // Ctrl+F opens FindReplaceBar
    (globalThis as any).window.dispatchEvent({
      type: 'keydown',
      key: 'f',
      ctrlKey: true,
      shiftKey: false,
      preventDefault: () => {},
    });
    expect(findBar.hidden).toBe(false);

    // #btn-ribbon-compact toggles compact ribbon mode
    const btnCompact = container.querySelector('#btn-ribbon-compact') as HTMLButtonElement;
    btnCompact.click();
    expect(shell.classList.contains('ribbon-compact')).toBe(true);
  });

  it('sanitizes HTML-prefixed markdown docs on load and blocks unsafe image URL schemes', async () => {
    currentApp = new WriterApp(container);
    currentApp.closeStartHub();
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;

    const unsafeFile = {
      name: 'evil.md',
      size: 128,
      text: async () => '<script>alert(1)</script><img src="x" onerror="alert(2)"><p>ข้อความปลอดภัย</p>',
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as File;

    const imported = await currentApp.getVaultManager().importFile(unsafeFile);
    const listItem = Array.from(container.querySelectorAll('.medoc-doc-list-item')).find(
      (el: any) => (el.dataset?.docId || el.getAttribute?.('data-doc-id')) === imported.id
    ) as HTMLElement | undefined;
    // Re-render sidebar via create/select or openStartHub recent click
    currentApp.openStartHub();
    const recentItem = Array.from(container.querySelectorAll('.medoc-recent-item')).find(
      (el: any) => (el.dataset?.docId || el.getAttribute?.('data-doc-id')) === imported.id
    ) as HTMLElement | undefined;
    expect(recentItem || listItem).toBeDefined();
    (recentItem || listItem)!.click();

    expect(paperPage.innerHTML).toContain('ข้อความปลอดภัย');
    expect(paperPage.innerHTML).not.toContain('<script');
    expect(paperPage.innerHTML).not.toContain('onerror');

    // Unsafe image URL scheme is rejected by #btn-ins-image modal confirm
    paperPage.innerHTML = '<p>ฐาน</p>';
    const btnImg = container.querySelector('#btn-ins-image') as HTMLButtonElement;
    btnImg.click();
    const urlInput = container.querySelector('#input-image-url') as HTMLInputElement;
    const confirmBtn = container.querySelector('#btn-image-confirm') as HTMLButtonElement;
    urlInput.value = 'javascript:alert(1)';
    urlInput.dispatchEvent({ type: 'input', target: urlInput } as any);
    confirmBtn.click();
    expect(paperPage.innerHTML).not.toContain('javascript:');
  });

  it('defaults #sel-line-spacing to 1.7 and inserts table body rows properly from thead', () => {
    currentApp = new WriterApp(container);
    const lineSpacing = container.querySelector('#sel-line-spacing') as HTMLSelectElement;
    expect(lineSpacing).not.toBeNull();
    const selectedOpt = Array.from(lineSpacing.querySelectorAll('option')).find(
      (opt: any) => opt.hasAttribute?.('selected') || opt.getAttribute?.('selected') !== null
    ) as HTMLElement | undefined;
    expect(selectedOpt?.getAttribute('value') || lineSpacing.value).toBe('1.7');

    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;
    paperPage.innerHTML = '<table><thead><tr><th>หัวข้อ</th></tr></thead><tbody></tbody></table>';
    const th = paperPage.querySelector('th') as HTMLElement;
    expect(th).not.toBeNull();
    th.click();

    const floatingBar = container.querySelector('#medoc-floating-bar') as HTMLElement;
    expect(floatingBar.hidden).toBe(false);

    const addRowBtn = floatingBar.querySelector('[data-act="add-row"]') as HTMLButtonElement;
    expect(addRowBtn).not.toBeNull();
    addRowBtn.click();

    const thead = paperPage.querySelector('thead')!;
    const tbody = paperPage.querySelector('tbody')!;
    expect(thead.querySelectorAll('tr').length).toBe(1);
    expect(tbody.querySelectorAll('tr').length).toBe(1);
    expect(tbody.querySelectorAll('td').length).toBe(1);
  });

  it('clears FindReplaceBar highlights before exportDocx', async () => {
    const doc = (globalThis as any).document;
    const origCreateTextNode = doc.createTextNode;
    const origCreateFragment = doc.createDocumentFragment;
    const proto = Object.getPrototypeOf(container) as any;
    const origNodeType = Object.getOwnPropertyDescriptor(proto, 'nodeType');
    const origChildNodes = Object.getOwnPropertyDescriptor(proto, 'childNodes');
    const origReplaceChild = proto.replaceChild;
    const origNormalize = proto.normalize;
    const origInnerHtml = Object.getOwnPropertyDescriptor(proto, 'innerHTML');
    const origOuterHtml = Object.getOwnPropertyDescriptor(proto, 'outerHTML');

    const createTextNode = (val: string) => ({
      nodeType: 3,
      nodeValue: val,
      parentNode: null as any,
      get textContent() { return this.nodeValue; },
      set textContent(v: string) { this.nodeValue = v; },
    });
    const syncNodes = (el: any, nodes: any[]) => {
      el._domNodes = nodes;
      el.children = nodes.filter(n => n.nodeType === 1);
      nodes.forEach(n => { n.parentNode = el; });
    };

    try {
      doc.createTextNode = createTextNode;
      doc.createDocumentFragment = () => ({
        nodeType: 11,
        children: [] as any[],
        appendChild(child: any) { this.children.push(child); return child; },
      });
      Object.defineProperty(proto, 'nodeType', { configurable: true, get() { return 1; } });
      Object.defineProperty(proto, 'childNodes', {
        configurable: true,
        get() { return this._domNodes || this.children; },
      });
      proto.replaceChild = function (newChild: any, oldChild: any) {
        const list = this._domNodes ? [...this._domNodes] : [...this.children];
        const idx = list.indexOf(oldChild);
        if (idx === -1) return oldChild;
        const incoming = newChild.nodeType === 11 ? newChild.children : [newChild];
        list.splice(idx, 1, ...incoming);
        syncNodes(this, list);
        return oldChild;
      };
      proto.normalize = function () {
        const list = this._domNodes || this.children;
        const merged: any[] = [];
        for (const node of list) {
          if (node.nodeType === 1) { node.normalize?.(); merged.push(node); }
          else if (node.nodeType === 3) {
            const prev = merged[merged.length - 1];
            if (prev && prev.nodeType === 3) prev.nodeValue += node.nodeValue;
            else if (node.nodeValue.length > 0) merged.push(node);
          }
        }
        syncNodes(this, merged);
      };
      Object.defineProperty(proto, 'innerHTML', {
        configurable: true,
        get() {
          if (this._domNodes) {
            return this._domNodes.map((n: any) => (n.nodeType === 3 ? n.nodeValue : n.outerHTML)).join('');
          }
          return origInnerHtml!.get!.call(this);
        },
        set(val: string) {
          this._domNodes = undefined;
          origInnerHtml!.set!.call(this, val);
        },
      });
      Object.defineProperty(proto, 'outerHTML', {
        configurable: true,
        get() {
          if (this._domNodes) {
            const attrs: string[] = [];
            if (this.id) attrs.push(`id="${this.id}"`);
            if (this.className) attrs.push(`class="${this.className}"`);
            for (const [k, v] of this.attributes.entries()) {
              if (k !== 'id' && k !== 'class') attrs.push(`${k}="${v}"`);
            }
            const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';
            const tag = this.tagName.toLowerCase();
            return `<${tag}${attrStr}>${this.innerHTML}</${tag}>`;
          }
          return origOuterHtml!.get!.call(this);
        },
      });

      currentApp = new WriterApp(container);
      const paperPage = container.querySelector('#medoc-paper-page') as any;
      const p = doc.createElement('p');
      syncNodes(p, [createTextNode('ข้อความราชการสำหรับการค้นหา')]);
      syncNodes(paperPage, [p]);

      const btnFind = container.querySelector('#btn-find-replace') as HTMLButtonElement;
      btnFind.click();
      const findInput = container.querySelector('#medoc-find-input') as HTMLInputElement;
      findInput.value = 'ราชการ';
      findInput.dispatchEvent({ type: 'input', target: findInput } as any);
      expect(paperPage.querySelectorAll('.medoc-find-match').length).toBe(1);

      await currentApp.exportDocx();
      expect(paperPage.querySelectorAll('.medoc-find-match').length).toBe(0);
      expect(paperPage.innerHTML).toBe('<p>ข้อความราชการสำหรับการค้นหา</p>');
    } finally {
      doc.createTextNode = origCreateTextNode;
      doc.createDocumentFragment = origCreateFragment;
      if (origNodeType) Object.defineProperty(proto, 'nodeType', origNodeType);
      else delete proto.nodeType;
      if (origChildNodes) Object.defineProperty(proto, 'childNodes', origChildNodes);
      else delete proto.childNodes;
      if (origReplaceChild) proto.replaceChild = origReplaceChild;
      else delete proto.replaceChild;
      if (origNormalize) proto.normalize = origNormalize;
      else delete proto.normalize;
      if (origInnerHtml) Object.defineProperty(proto, 'innerHTML', origInnerHtml);
      if (origOuterHtml) Object.defineProperty(proto, 'outerHTML', origOuterHtml);
    }
  });

  it('renders Thai official templates (memo, letter, meeting) as rich formatted HTML without raw markdown or escaped HTML tokens', () => {
    currentApp = new WriterApp(container);
    currentApp.closeStartHub();
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;

    currentApp.loadTemplate('memo');
    expect(paperPage.innerHTML).toContain('<h1>บันทึกข้อความ</h1>');
    expect(paperPage.innerHTML).toContain('<strong>ส่วนราชการ:</strong>');
    expect(paperPage.innerHTML).toContain('<hr>');
    expect(paperPage.innerHTML).toContain('<br>');
    expect(paperPage.innerHTML).not.toContain('**');
    expect(paperPage.innerHTML).not.toContain('&lt;br&gt;');
    expect(paperPage.innerHTML).not.toContain('<p>---</p>');

    currentApp.loadTemplate('letter');
    expect(paperPage.innerHTML).toContain('<div align="center">');
    expect(paperPage.innerHTML).toContain('<h1>ครุฑ</h1>');
    expect(paperPage.innerHTML).toContain('<div align="right">');
    expect(paperPage.innerHTML).toContain('<strong>ที่</strong>');
    expect(paperPage.innerHTML).toContain('<br>');
    expect(paperPage.innerHTML).not.toContain('**');
    expect(paperPage.innerHTML).not.toContain('&lt;br&gt;');
    expect(paperPage.innerHTML).not.toContain('&lt;div');

    currentApp.loadTemplate('meeting');
    expect(paperPage.innerHTML).toContain('<h1>รายงานการประชุม</h1>');
    expect(paperPage.innerHTML).toContain('<strong>วาระที่ ๑:');
    expect(paperPage.innerHTML).toContain('<hr>');
    expect(paperPage.innerHTML).toContain('<br>');
    expect(paperPage.innerHTML).not.toContain('**');
    expect(paperPage.innerHTML).not.toContain('&lt;br&gt;');
  });

  it('renders starter Markdown docs (Welcome to meDocs.md) into WYSIWYG paper without frontmatter or raw markdown tokens, while blocking XSS in .md imports', async () => {
    currentApp = new WriterApp(container);
    currentApp.closeStartHub();
    const paperPage = container.querySelector('#medoc-paper-page') as HTMLElement;

    const welcomeDoc = currentApp.getVaultManager().getDocuments().find(d => d.id === 'doc-welcome');
    expect(welcomeDoc).toBeDefined();
    (currentApp as any).switchDocument(welcomeDoc);

    expect(paperPage.innerHTML).toContain('<h1>Welcome to meDocs Studio</h1>');
    expect(paperPage.innerHTML).toContain('<strong>meDocs</strong>');
    expect(paperPage.innerHTML).toContain('<table class="medoc-paper-table">');
    expect(paperPage.innerHTML).toContain('class="medoc-math-display"');
    expect(paperPage.innerHTML).toContain('class="medoc-math-inline"');
    expect(paperPage.innerHTML).not.toContain('title: Welcome to meDocs Studio');
    expect(paperPage.innerHTML).not.toContain('**Active Production**');
    expect(paperPage.innerHTML).not.toContain('| :--- |');

    const maliciousMdFile = {
      name: 'xss-note.md',
      size: 200,
      text: async () => `---
title: Evil Doc
---

# หัวข้อปลอดภัย

**ข้อความหนา**

<script>alert("xss")</script>
<img src="x" onerror="steal()" />
[คลิก](javascript:alert(1))`,
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as File;

    const imported = await currentApp.getVaultManager().importFile(maliciousMdFile);
    (currentApp as any).switchDocument(imported);

    expect(paperPage.innerHTML).toContain('<h1>หัวข้อปลอดภัย</h1>');
    expect(paperPage.innerHTML).toContain('<strong>ข้อความหนา</strong>');
    expect(paperPage.innerHTML).not.toContain('title: Evil Doc');
    expect(paperPage.innerHTML).not.toContain('<script');
    expect(paperPage.innerHTML).not.toContain('onerror');
    expect(paperPage.innerHTML).not.toContain('javascript:');
  });

  it('preserves Markdown source on Ctrl+S even when browser normalizes rendered HTML, and keeps KaTeX SVG in A4 Pages mode', async () => {
    const proto = MockElement.prototype as any;
    const origInnerHtml = Object.getOwnPropertyDescriptor(proto, 'innerHTML')!;
    const createdBlobs: Blob[] = [];
    const origUrl = (globalThis as any).URL;
    (globalThis as any).URL = {
      createObjectURL: vi.fn((blob: Blob) => {
        createdBlobs.push(blob);
        return 'blob:test';
      }),
      revokeObjectURL: vi.fn(),
    };

    try {
      // Simulate real browser CSS normalization (stripping trailing semicolons inside style="...")
      Object.defineProperty(proto, 'innerHTML', {
        configurable: true,
        get() {
          return origInnerHtml.get!.call(this);
        },
        set(val: string) {
          const normalized = typeof val === 'string'
            ? val.replace(/style="([^"]*?);"/g, 'style="$1"')
            : val;
          origInnerHtml.set!.call(this, normalized);
        },
      });

      currentApp = new WriterApp(container);
      currentApp.closeStartHub();
      const welcomeDoc = currentApp.getVaultManager().getDocuments().find(d => d.id === 'doc-welcome')!;
      const originalMd = welcomeDoc.content;
      (currentApp as any).switchDocument(welcomeDoc);

      await currentApp.saveCurrentDocument(false);
      expect(welcomeDoc.content).toBe(originalMd);
      expect(welcomeDoc.content.startsWith('---')).toBe(true);
      expect(createdBlobs.length).toBe(1);
      expect(await createdBlobs[0].text()).toBe(originalMd);

      // Verify getPaperContent (used by A4 Pages view & PDF export) keeps KaTeX <svg> and top: layout
      const paperContent = (currentApp as any).getPaperContent();
      expect(paperContent.body).toContain('<svg');
      expect(paperContent.body).toContain('top:');
    } finally {
      Object.defineProperty(proto, 'innerHTML', origInnerHtml);
      (globalThis as any).URL = origUrl;
    }
  });
});
