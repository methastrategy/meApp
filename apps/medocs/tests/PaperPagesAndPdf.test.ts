import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, PDFPage } from 'pdf-lib';
import { setupMockDom } from '../../../packages/studio-shell/tests/mock-dom.js';
import {
  MAX_PAGE_NUMBER_START,
  PAGE_FIELD_HTML,
  hasPageField,
  isPageNumberStart,
  wordSectionStart,
} from '../src/engines/PageNumbering.js';
import * as PaperPagesModule from '../src/engines/PaperPages.js';
const { loadPaperFonts, renderPaperPages, watchPaperImages } = PaperPagesModule;
import * as PaperPdfModule from '../src/engines/PaperPdf.js';
import { WriterApp } from '../src/components/WriterApp.js';

function createMemoryStorage(): Storage {
  const store: Record<string, string> = {};
  return {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => { store[key] = String(value); },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    key: (index: number) => Object.keys(store)[index] ?? null,
    get length() { return Object.keys(store).length; },
  };
}

/**
 * Minimal DOM implementation supporting Text nodes, Range slicing, and
 * configurable A4 body scrollHeight/clientHeight for PaperPages tests.
 */
function createPaperDom(maxBodyUnits = 100) {
  const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);

  class FakeNode {
    public static readonly TEXT_NODE = 3;
    public nodeType: number;
    public parentNode: FakeElement | null = null;
    public childNodes: FakeNode[] = [];
    public ownerDocument: any;
    constructor(nodeType: number, ownerDocument: any) {
      this.nodeType = nodeType;
      this.ownerDocument = ownerDocument;
    }
    public hasChildNodes() { return this.childNodes.length > 0; }
    public get firstChild(): FakeNode | null { return this.childNodes[0] ?? null; }
    public cloneNode(deep = false): FakeNode {
      throw new Error(`cloneNode(${deep}) not implemented`);
    }
  }

  class FakeText extends FakeNode {
    public data: string;
    constructor(data: string, ownerDocument: any) {
      super(3, ownerDocument);
      this.data = data;
    }
    public get textContent(): string { return this.data; }
    public set textContent(v: string) { this.data = v; }
    public override cloneNode(): FakeText {
      return new FakeText(this.data, this.ownerDocument);
    }
  }

  class FakeFragment extends FakeNode {
    constructor(ownerDocument: any) {
      super(11, ownerDocument);
    }
    public append(...nodes: Array<FakeNode | string>) {
      for (const n of nodes) {
        const node = typeof n === 'string' ? new FakeText(n, this.ownerDocument) : n;
        if (node instanceof FakeFragment) {
          this.append(...[...node.childNodes]);
        } else {
          if (node.parentNode) {
            const idx = node.parentNode.childNodes.indexOf(node);
            if (idx !== -1) node.parentNode.childNodes.splice(idx, 1);
          }
          node.parentNode = this as any;
          this.childNodes.push(node);
        }
      }
    }
    public override cloneNode(deep = false): FakeFragment {
      const copy = new FakeFragment(this.ownerDocument);
      if (deep) {
        for (const c of this.childNodes) copy.append(c.cloneNode(true));
      }
      return copy;
    }
  }

  class FakeElement extends FakeNode {
    public tagName: string;
    public style: Record<string, string> = {};
    public dataset: Record<string, string>;
    public attrs = new Map<string, string>();
    public listeners = new Map<string, Array<{ fn: Function; once: boolean }>>();
    public complete = true;

    constructor(tag: string, ownerDocument: any) {
      super(1, ownerDocument);
      this.tagName = tag.toUpperCase();
      const rawDataset: Record<string, string> = {};
      this.dataset = new Proxy(rawDataset, {
        set: (target, prop: string, value: string) => {
          target[prop] = String(value);
          const attr = 'data-' + prop.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`);
          this.attrs.set(attr, String(value));
          return true;
        },
      });
    }

    public get className() { return this.attrs.get('class') ?? ''; }
    public set className(val: string) { this.attrs.set('class', val); }
    public get childElementCount() {
      return this.childNodes.filter(c => c instanceof FakeElement).length;
    }
    public get children(): FakeElement[] {
      return this.childNodes.filter((c): c is FakeElement => c instanceof FakeElement);
    }
    public setAttribute(name: string, val: string) {
      this.attrs.set(name, String(val));
      if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = String(val);
      }
    }
    public getAttribute(name: string) { return this.attrs.get(name) ?? null; }
    public hasAttribute(name: string) { return this.attrs.has(name); }
    public append(...nodes: Array<FakeNode | string>) {
      for (const n of nodes) {
        if (typeof n === 'string') {
          const t = new FakeText(n, this.ownerDocument);
          t.parentNode = this;
          this.childNodes.push(t);
        } else if (n instanceof FakeFragment) {
          this.append(...[...n.childNodes]);
          n.childNodes = [];
        } else {
          if (n.parentNode) {
            const idx = n.parentNode.childNodes.indexOf(n);
            if (idx !== -1) n.parentNode.childNodes.splice(idx, 1);
          }
          n.parentNode = this;
          this.childNodes.push(n);
        }
      }
    }
    public replaceChildren(...nodes: Array<FakeNode | string>) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = [];
      this.append(...nodes);
    }
    public remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx !== -1) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }
    public get textContent(): string {
      return this.childNodes.map(c => (c as any).textContent ?? '').join('');
    }
    public set textContent(v: string) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = v ? [new FakeText(v, this.ownerDocument)] : [];
      if (this.childNodes[0]) this.childNodes[0].parentNode = this;
    }
    public get innerHTML(): string {
      return this.childNodes.map(c => (c instanceof FakeElement ? c.outerHTML : (c as FakeText).data)).join('');
    }
    public set innerHTML(html: string) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = parseInto(html, this);
    }
    public get outerHTML(): string {
      const attrs = Array.from(this.attrs.entries()).map(([k, v]) => ` ${k}="${v}"`).join('');
      const tag = this.tagName.toLowerCase();
      if (VOID.has(tag)) return `<${tag}${attrs}>`;
      return `<${tag}${attrs}>${this.innerHTML}</${tag}>`;
    }
    public matches(selector: string): boolean {
      const parts = selector.split(',').map(s => s.trim());
      return parts.some(part => {
        if (part.startsWith('.')) return this.className.split(/\s+/).includes(part.slice(1));
        if (part.startsWith('[')) {
          const inner = part.slice(1, -1);
          const eq = inner.indexOf('=');
          if (eq === -1) return this.hasAttribute(inner);
          const k = inner.slice(0, eq);
          const v = inner.slice(eq + 1).replace(/^['"]|['"]$/g, '');
          return this.getAttribute(k) === v;
        }
        return this.tagName.toLowerCase() === part.toLowerCase();
      });
    }
    public querySelectorAll(selector: string): FakeElement[] {
      const out: FakeElement[] = [];
      const walk = (el: FakeElement) => {
        for (const c of el.childNodes) {
          if (c instanceof FakeElement) {
            if (c.matches(selector)) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    }
    public querySelector(selector: string): FakeElement | null {
      return this.querySelectorAll(selector)[0] ?? null;
    }
    public addEventListener(evt: string, fn: Function, opts?: { once?: boolean }) {
      const list = this.listeners.get(evt) ?? [];
      list.push({ fn, once: Boolean(opts?.once) });
      this.listeners.set(evt, list);
    }
    public dispatchEvent(evt: any) {
      const list = [...(this.listeners.get(evt.type) ?? [])];
      const remaining = (this.listeners.get(evt.type) ?? []).filter(entry => !entry.once);
      this.listeners.set(evt.type, remaining);
      list.forEach(entry => entry.fn(evt));
      return true;
    }
    public override cloneNode(deep = false): FakeElement {
      const copy = new FakeElement(this.tagName, this.ownerDocument);
      for (const [k, v] of this.attrs.entries()) copy.setAttribute(k, v);
      copy.style = { ...this.style };
      if (deep) {
        for (const c of this.childNodes) copy.append(c.cloneNode(true));
      }
      return copy;
    }
    public get clientHeight(): number {
      return this.className.includes('medoc-a4-body') ? maxBodyUnits : 100;
    }
    public get offsetHeight(): number {
      return Math.max(10, this.textContent.length);
    }
    public get scrollHeight(): number {
      if (!this.className.includes('medoc-a4-body')) return 0;
      return this.children.reduce((sum, el) => sum + Math.max(10, el.textContent.length), 0);
    }
  }

  function parseInto(html: string, parent: FakeElement): FakeNode[] {
    const root = new FakeElement('ROOT', parent.ownerDocument);
    const stack: FakeElement[] = [root];
    const tokenRegex = /<!--[\s\S]*?-->|<(\/)?([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
    let m;
    while ((m = tokenRegex.exec(html)) !== null) {
      if (m[0].startsWith('<!--')) continue;
      if (m[4]) {
        const t = new FakeText(m[4], parent.ownerDocument);
        const cur = stack[stack.length - 1];
        t.parentNode = cur === root ? parent : cur;
        cur.childNodes.push(t);
      } else if (m[1]) {
        const lower = m[2].toLowerCase();
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tagName.toLowerCase() === lower) {
            stack.length = i;
            break;
          }
        }
      } else if (m[2]) {
        const el = new FakeElement(m[2], parent.ownerDocument);
        const cur = stack[stack.length - 1];
        el.parentNode = cur === root ? parent : cur;
        cur.childNodes.push(el);
        const attrsStr = m[3] || '';
        const attrRegex = /([a-zA-Z0-9-_:]+)(?:=["']([^"']*)["'])?/g;
        let am;
        while ((am = attrRegex.exec(attrsStr)) !== null) {
          el.setAttribute(am[1], am[2] ?? '');
        }
        if (!attrsStr.trim().endsWith('/') && !VOID.has(m[2].toLowerCase())) {
          stack.push(el);
        }
      }
    }
    return root.childNodes;
  }

  function sliceNode(node: FakeNode, startNode: FakeNode, startOffset: number, endNode: FakeNode, endOffset: number): FakeNode | null {
    // Compare node order via DFS inside common root
    const collect = (n: FakeNode): FakeNode[] => {
      const all: FakeNode[] = [n];
      for (const c of n.childNodes) all.push(...collect(c));
      return all;
    };
    const root = (() => {
      let r: FakeNode = startNode;
      while (r.parentNode) r = r.parentNode;
      return r;
    })();
    const order = collect(root);
    const pos = new Map(order.map((n, i) => [n, i]));

    function endpointPos(target: FakeNode, offset: number): [number, number] {
      if (target instanceof FakeText) return [pos.get(target)!, offset];
      if (offset >= target.childNodes.length) {
        const lastDesc = collect(target).at(-1)!;
        return [pos.get(lastDesc)! + 0.5, 0];
      }
      return [pos.get(target.childNodes[offset])!, 0];
    }

    const [sIdx, sOff] = endpointPos(startNode, startOffset);
    const [eIdx, eOff] = endpointPos(endNode, endOffset);

    function cloneRangePart(cur: FakeNode): FakeNode | null {
      const idx = pos.get(cur)!;
      if (cur instanceof FakeText) {
        if (idx < sIdx || idx > eIdx) return null;
        const from = idx === sIdx ? sOff : 0;
        const to = idx === eIdx ? eOff : cur.data.length;
        if (from >= to) return null;
        return new FakeText(cur.data.slice(from, to), cur.ownerDocument);
      }
      const desc = collect(cur);
      const minIdx = pos.get(cur)!;
      const maxIdx = pos.get(desc.at(-1)!)!;
      if (maxIdx < sIdx || minIdx > eIdx) return null;
      const out = cur === root ? new FakeFragment(cur.ownerDocument) : cur.cloneNode(false);
      for (const child of cur.childNodes) {
        const cloned = cloneRangePart(child);
        if (cloned) {
          if (out instanceof FakeFragment) out.append(cloned);
          else (out as FakeElement).append(cloned);
        }
      }
      return out;
    }

    return cloneRangePart(root);
  }

  const doc: any = {
    createElement: (tag: string) => new FakeElement(tag, doc),
    createRange: () => {
      let startNode: FakeNode;
      let startOffset = 0;
      let endNode: FakeNode;
      let endOffset = 0;
      return {
        selectNodeContents(node: FakeNode) {
          startNode = node;
          startOffset = 0;
          endNode = node;
          endOffset = node instanceof FakeText ? node.data.length : node.childNodes.length;
        },
        setStart(node: FakeNode, offset: number) {
          startNode = node;
          startOffset = offset;
        },
        setEnd(node: FakeNode, offset: number) {
          endNode = node;
          endOffset = offset;
        },
        setStartAfter(node: FakeNode) {
          startNode = node.parentNode!;
          startOffset = startNode.childNodes.indexOf(node) + 1;
        },
        setEndBefore(node: FakeNode) {
          endNode = node.parentNode!;
          endOffset = endNode.childNodes.indexOf(node);
        },
        cloneContents() {
          const res = sliceNode(startNode, startNode, startOffset, endNode, endOffset);
          if (res instanceof FakeFragment) return res;
          const frag = new FakeFragment(doc);
          if (res) frag.append(res);
          return frag;
        },
      };
    },
  };

  return { doc, FakeElement, FakeText, FakeNode };
}

describe('meDocs Studio — PageNumbering, Discrete A4 Pages & Thai PDF Export', () => {
  let originalNode: any;
  let originalElement: any;
  let originalHTMLElement: any;

  beforeEach(() => {
    originalNode = (globalThis as any).Node;
    originalElement = (globalThis as any).Element;
    originalHTMLElement = (globalThis as any).HTMLElement;
  });

  afterEach(() => {
    (globalThis as any).Node = originalNode;
    (globalThis as any).Element = originalElement;
    (globalThis as any).HTMLElement = originalHTMLElement;
  });

  it('validates PageNumbering boundaries and Word section start offsets', () => {
    expect(isPageNumberStart(1)).toBe(true);
    expect(isPageNumberStart(MAX_PAGE_NUMBER_START)).toBe(true);
    expect(isPageNumberStart(0)).toBe(false);
    expect(isPageNumberStart(-5)).toBe(false);
    expect(isPageNumberStart(1.5)).toBe(false);
    expect(isPageNumberStart(MAX_PAGE_NUMBER_START + 1)).toBe(false);
    expect(isPageNumberStart(Number.NaN)).toBe(false);

    expect(wordSectionStart({ start: 1, hideCover: false })).toBe(1);
    expect(wordSectionStart({ start: 1, hideCover: true })).toBe(0);
    expect(wordSectionStart({ start: 5, hideCover: true })).toBe(4);

    expect(hasPageField(`<p>หน้า ${PAGE_FIELD_HTML}</p>`)).toBe(true);
    expect(hasPageField('<p>ไม่มีเลขหน้า</p>')).toBe(false);
  });

  it('loads all 4 Sarabun font weights for A4 measurement', async () => {
    const calls: Array<[string, string]> = [];
    const fonts = {
      load: vi.fn(async (font: string, text?: string) => {
        calls.push([font, text ?? '']);
        return [] as any;
      }),
    } as unknown as FontFaceSet;

    await loadPaperFonts(fonts);
    expect(calls).toHaveLength(4);
    expect(calls.map(c => c[0])).toEqual([
      '400 16pt "meDocs Sarabun"',
      '700 16pt "meDocs Sarabun"',
      'italic 400 16pt "meDocs Sarabun"',
      'italic 700 16pt "meDocs Sarabun"',
    ]);
  });

  it('renders discrete A4 cards across manual breaks, cover hiding, and first-page headers/footers', () => {
    const { doc, FakeElement, FakeNode } = createPaperDom(500);
    (globalThis as any).Node = FakeNode;
    (globalThis as any).Element = FakeElement;
    (globalThis as any).HTMLElement = FakeElement;

    const stack = doc.createElement('div');
    const body = `<p>หน้าปก</p><div data-page-break="true"></div><p>บทที่ ๑</p><div data-page-break="true"></div><p>บทที่ ๒</p>`;

    // 1. Default undefined pageNumbering shows "หน้า i จาก N"
    const defaultPages = renderPaperPages(stack, {
      body,
      header: '<p>หัวปกติ</p>',
      footer: `<p>ท้าย ${PAGE_FIELD_HTML}</p>`,
      margin: 'narrow',
      orientation: 'landscape',
      typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
    });
    expect(defaultPages).toHaveLength(3);
    expect(defaultPages[0].getAttribute('data-margin')).toBe('narrow');
    expect(defaultPages[0].getAttribute('data-orientation')).toBe('landscape');
    expect(defaultPages[0].getAttribute('aria-label')).toBe('หน้า 1 จาก 3');
    expect(defaultPages[0].querySelector('.medoc-a4-number')?.textContent).toBe('หน้า 1 จาก 3');
    expect(defaultPages[2].querySelector('.medoc-a4-number')?.textContent).toBe('หน้า 3 จาก 3');

    // 2. pageNumbering: null suppresses page numbers and strips PAGE_FIELD_SELECTOR
    const unnumbered = renderPaperPages(stack, {
      body,
      header: '',
      footer: `<p>ท้าย ${PAGE_FIELD_HTML}</p>`,
      margin: 'normal',
      orientation: 'portrait',
      pageNumbering: null,
      typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
    });
    expect(unnumbered[0].querySelector('[data-page-number="true"]')).toBeNull();
    expect(unnumbered[1].querySelector('.medoc-a4-number')?.textContent).toBe('');

    // 3. pageNumbering: { start: 3, hideCover: true } with firstPage override
    const coverHidden = renderPaperPages(stack, {
      body,
      header: '<p>หัวเนื้อหา</p>',
      footer: `<p>หน้า ${PAGE_FIELD_HTML}</p>`,
      margin: 'normal',
      orientation: 'portrait',
      firstPage: { headerHtml: '<p>หัวหน้าปก</p>', footerHtml: '<p>ท้ายหน้าปก</p>' },
      pageNumbering: { start: 3, hideCover: true },
      typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
    });
    expect(coverHidden[0].querySelector('header')?.innerHTML).toContain('หัวหน้าปก');
    expect(coverHidden[0].querySelector('footer')?.innerHTML).toContain('ท้ายหน้าปก');
    expect(coverHidden[1].querySelector('header')?.innerHTML).toContain('หัวเนื้อหา');
    expect(coverHidden[1].querySelector('[data-page-number="true"]')?.textContent).toBe('3');
    expect(coverHidden[2].querySelector('[data-page-number="true"]')?.textContent).toBe('4');
  });

  it('splits overflowing Thai paragraphs across A4 pages at word boundaries and watches images', () => {
    const { doc, FakeElement, FakeNode } = createPaperDom(45);
    (globalThis as any).Node = FakeNode;
    (globalThis as any).Element = FakeElement;
    (globalThis as any).HTMLElement = FakeElement;

    const stack = doc.createElement('div');
    const longThai = 'การทดสอบการตัดหน้ากระดาษภาษาไทยอัตโนมัติในระบบเอกสารดิจิทัลสารบรรณ เพื่อให้ข้อความไหลข้ามหน้าได้อย่างสมบูรณ์';
    const pages = renderPaperPages(stack, {
      body: `<p>${longThai}</p>`,
      header: '',
      footer: '',
      margin: 'normal',
      orientation: 'portrait',
      typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
    });

    expect(pages.length).toBeGreaterThan(1);
    const combinedText = pages.map(p => p.querySelector('.medoc-a4-body')?.textContent ?? '').join('');
    expect(combinedText).toBe(longThai);

    // watchPaperImages attaches one-shot load listener only to incomplete images
    const imgComplete = doc.createElement('img');
    imgComplete.complete = true;
    const imgPending = doc.createElement('img');
    imgPending.complete = false;
    const holder = doc.createElement('div');
    holder.append(imgComplete, imgPending);

    const onLayout = vi.fn();
    watchPaperImages(holder, onLayout);
    imgComplete.dispatchEvent({ type: 'load' });
    expect(onLayout).not.toHaveBeenCalled();

    imgPending.dispatchEvent({ type: 'load' });
    imgPending.dispatchEvent({ type: 'load' });
    expect(onLayout).toHaveBeenCalledTimes(1);

    // Trailing whitespace remainder does not spawn a blank A4 page
    const { doc: docTight, FakeElement: TightEl, FakeNode: TightNode } = createPaperDom(20);
    (globalThis as any).Node = TightNode;
    (globalThis as any).Element = TightEl;
    (globalThis as any).HTMLElement = TightEl;
    const tightStack = docTight.createElement('div');
    const trimmedPages = renderPaperPages(tightStack, {
      body: '<p>ข้อความไทยที่พอดีหน้า      </p>',
      header: '',
      footer: '',
      margin: 'normal',
      orientation: 'portrait',
      typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
    });
    expect(trimmedPages).toHaveLength(1);
  });

  it('exports real Thai PDF via PaperPdf with embedded Sarabun fonts while skipping .katex-mathml, transparent fills, and broken images', async () => {
    const { doc, FakeElement, FakeNode, FakeText } = createPaperDom(500);
    (globalThis as any).Node = FakeNode;
    (globalThis as any).Element = FakeElement;
    (globalThis as any).HTMLElement = FakeElement;

    const origFetch = globalThis.fetch;
    const origGetComputedStyle = (globalThis as any).getComputedStyle;
    const origNodeFilter = (globalThis as any).NodeFilter;

    try {
      const fontsDir = path.resolve(__dirname, '../web-public/fonts');
      const requestedFonts: string[] = [];
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const fileName = String(input).split('/').pop()!;
        requestedFonts.push(fileName);
        const bytes = fs.readFileSync(path.join(fontsDir, fileName));
        return new Response(bytes, { status: 200 });
      }) as any;

      (globalThis as any).NodeFilter = { SHOW_TEXT: 4 };
      doc.baseURI = 'https://medocument.vercel.app/';
      doc.fonts = { load: vi.fn(async () => []) };

      // Augment FakeElement & FakeRange with layout geometry needed by PaperPdf
      const origCreateElement = doc.createElement;
      doc.createElement = (tag: string) => {
        const el = origCreateElement(tag);
        el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 794, bottom: 1123, width: 794, height: 1123 });
        if (tag === 'img') {
          el.naturalWidth = 0;
          el.naturalHeight = 0;
          el.decode = async () => { throw new Error('Offline image'); };
        }
        if (tag === 'canvas') {
          el.getContext = () => ({
            font: '',
            measureText: () => ({ fontBoundingBoxAscent: 16 }),
          });
        }
        return el;
      };
      (FakeElement.prototype as any).getBoundingClientRect = function () {
        return { left: 20, top: 40, right: 400, bottom: 64, width: 380, height: 24 };
      };
      (FakeElement.prototype as any).closest = function (selector: string) {
        const parts = selector.split(',').map((s: string) => s.trim());
        let cur: any = this;
        while (cur) {
          if (parts.some((p: string) => cur.matches?.(p))) return cur;
          cur = cur.parentNode;
        }
        return null;
      };
      const origCreateRange = doc.createRange;
      doc.createRange = () => {
        const range = origCreateRange();
        range.getClientRects = () => [{ left: 24, top: 48, right: 240, bottom: 68, width: 216, height: 20 }];
        return range;
      };
      doc.createTreeWalker = (root: any) => {
        const texts: any[] = [];
        const walk = (n: any) => {
          if (n instanceof FakeText) texts.push(n);
          for (const c of n.childNodes ?? []) walk(c);
        };
        walk(root);
        let idx = 0;
        return {
          nextNode: () => (idx < texts.length ? texts[idx++] : null),
        };
      };
      Object.defineProperty(FakeNode.prototype, 'parentElement', {
        get() { return this.parentNode instanceof FakeElement ? this.parentNode : null; },
        configurable: true,
      });

      (globalThis as any).getComputedStyle = (el: any) => {
        const tag = el.tagName?.toLowerCase?.();
        return {
          display: 'block',
          visibility: 'visible',
          fontWeight: tag === 'strong' ? 'bold' : '400',
          fontStyle: '',
          fontSize: '16px',
          color: 'rgb(15, 23, 42)',
          backgroundColor: 'transparent',
          borderTopColor: 'transparent',
          borderTopWidth: '0px',
        };
      };

      const container = doc.createElement('div');
      const pdfBytes = await PaperPdfModule.exportPaperPdf(container, 'ทดสอบภาษาไทย', {
        body: '<p>คำสั่ง <strong>สารบรรณ</strong></p><span class="katex"><span class="katex-mathml">HIDDEN_MATHML</span><span class="katex-html">E=mc2</span></span><img src="https://offline.example/pic.png" />',
        header: '',
        footer: '',
        margin: 'normal',
        orientation: 'portrait',
        typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
      });

      expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-');
      const parsed = await PDFDocument.load(pdfBytes);
      expect(parsed.getPageCount()).toBe(1);
      expect(requestedFonts).toContain('Sarabun-Regular.ttf');
      expect(requestedFonts).toContain('Sarabun-Bold.ttf');
      expect(requestedFonts).not.toContain('Sarabun-Italic.ttf');

      const rawPdfText = new TextDecoder('latin1').decode(pdfBytes);
      expect(rawPdfText).not.toContain('HIDDEN_MATHML');
    } finally {
      globalThis.fetch = origFetch;
      (globalThis as any).getComputedStyle = origGetComputedStyle;
      (globalThis as any).NodeFilter = origNodeFilter;
    }
  });

  it('renders per-side borders via drawLine (blockquote left, hr zero-height top, td 4-sided with opacity) and skips hidden elements', async () => {
    const { doc, FakeElement, FakeNode, FakeText } = createPaperDom(500);
    (globalThis as any).Node = FakeNode;
    (globalThis as any).Element = FakeElement;
    (globalThis as any).HTMLElement = FakeElement;

    const origFetch = globalThis.fetch;
    const origGetComputedStyle = (globalThis as any).getComputedStyle;
    const origNodeFilter = (globalThis as any).NodeFilter;

    try {
      const fontsDir = path.resolve(__dirname, '../web-public/fonts');
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const fileName = String(input).split('/').pop()!;
        const bytes = fs.readFileSync(path.join(fontsDir, fileName));
        return new Response(bytes, { status: 200 });
      }) as any;

      (globalThis as any).NodeFilter = { SHOW_TEXT: 4 };
      doc.baseURI = 'https://medocument.vercel.app/';
      doc.fonts = { load: vi.fn(async () => []) };

      const origCreateElement = doc.createElement;
      const createdStages: any[] = [];
      doc.createElement = (tag: string) => {
        const el = origCreateElement(tag);
        el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 794, bottom: 1123, width: 794, height: 1123 });
        if (tag === 'div') createdStages.push(el);
        if (tag === 'canvas') {
          el.getContext = () => ({
            font: '',
            measureText: () => ({ fontBoundingBoxAscent: 16 }),
          });
        }
        return el;
      };
      (FakeElement.prototype as any).getBoundingClientRect = function () {
        const tag = this.tagName?.toLowerCase?.();
        if (tag === 'blockquote') return { left: 40, top: 80, right: 440, bottom: 120, width: 400, height: 40 };
        if (tag === 'hr') return { left: 40, top: 140, right: 440, bottom: 140, width: 400, height: 0 };
        if (tag === 'td') return { left: 40, top: 160, right: 240, bottom: 200, width: 200, height: 40 };
        return { left: 40, top: 220, right: 240, bottom: 244, width: 200, height: 24 };
      };
      (FakeElement.prototype as any).closest = function (selector: string) {
        const parts = selector.split(',').map((s: string) => s.trim());
        let cur: any = this;
        while (cur) {
          if (parts.some((p: string) => cur.matches?.(p))) return cur;
          cur = cur.parentNode;
        }
        return null;
      };
      const origCreateRange = doc.createRange;
      doc.createRange = () => {
        const range = origCreateRange();
        range.getClientRects = () => [{ left: 44, top: 88, right: 240, bottom: 108, width: 196, height: 20 }];
        return range;
      };
      doc.createTreeWalker = (root: any) => {
        const texts: any[] = [];
        const walk = (n: any) => {
          if (n instanceof FakeText) texts.push(n);
          for (const c of n.childNodes ?? []) walk(c);
        };
        walk(root);
        let idx = 0;
        return {
          nextNode: () => (idx < texts.length ? texts[idx++] : null),
        };
      };
      Object.defineProperty(FakeNode.prototype, 'parentElement', {
        get() { return this.parentNode instanceof FakeElement ? this.parentNode : null; },
        configurable: true,
      });

      const emptySide = { width: '0px', color: 'transparent', style: 'none' };
      (globalThis as any).getComputedStyle = (el: any) => {
        const tag = el.tagName?.toLowerCase?.();
        const hiddenMode = el.getAttribute?.('data-hidden-mode');
        const base = {
          display: hiddenMode === 'display' ? 'none' : 'block',
          visibility: hiddenMode === 'visibility' ? 'hidden' : 'visible',
          opacity: hiddenMode === 'opacity' ? '0' : '1',
          fontWeight: '400',
          fontStyle: '',
          fontSize: '16px',
          color: 'rgb(15, 23, 42)',
          backgroundColor: 'transparent',
          borderTopWidth: emptySide.width,
          borderTopColor: emptySide.color,
          borderTopStyle: emptySide.style,
          borderRightWidth: emptySide.width,
          borderRightColor: emptySide.color,
          borderRightStyle: emptySide.style,
          borderBottomWidth: emptySide.width,
          borderBottomColor: emptySide.color,
          borderBottomStyle: emptySide.style,
          borderLeftWidth: emptySide.width,
          borderLeftColor: emptySide.color,
          borderLeftStyle: emptySide.style,
        };
        if (hiddenMode || el.hasAttribute?.('hidden') || el.getAttribute?.('data-inside-hidden') === 'true') {
          return {
            ...base,
            backgroundColor: 'rgb(255, 0, 0)',
            borderTopWidth: '3px',
            borderTopColor: 'rgb(255, 0, 0)',
            borderTopStyle: 'solid',
          };
        }
        if (tag === 'blockquote') {
          return {
            ...base,
            backgroundColor: 'rgb(240, 253, 250)',
            borderLeftWidth: '4px',
            borderLeftColor: 'rgb(15, 118, 110)',
            borderLeftStyle: 'solid',
          };
        }
        if (tag === 'hr') {
          return {
            ...base,
            borderTopWidth: '2px',
            borderTopColor: 'rgba(203, 213, 225, 0.5)',
            borderTopStyle: 'solid',
          };
        }
        if (tag === 'td') {
          return {
            ...base,
            borderTopWidth: '1px',
            borderTopColor: 'rgb(100, 116, 139)',
            borderTopStyle: 'solid',
            borderRightWidth: '1px',
            borderRightColor: 'rgb(100, 116, 139)',
            borderRightStyle: 'solid',
            borderBottomWidth: '1px',
            borderBottomColor: 'rgb(100, 116, 139)',
            borderBottomStyle: 'solid',
            borderLeftWidth: '1px',
            borderLeftColor: 'rgb(100, 116, 139)',
            borderLeftStyle: 'solid',
          };
        }
        return base;
      };

      const drawLineSpy = vi.spyOn(PDFPage.prototype, 'drawLine');
      const drawRectSpy = vi.spyOn(PDFPage.prototype, 'drawRectangle');
      const drawTextSpy = vi.spyOn(PDFPage.prototype, 'drawText');

      const container = doc.createElement('div');
      const pdfBytes = await PaperPdfModule.exportPaperPdf(container, 'Border Geometry', {
        body: [
          '<blockquote>อ้างอิง</blockquote>',
          '<hr />',
          '<table><tbody><tr><td>เซลล์</td></tr></tbody></table>',
          '<blockquote hidden>ซ่อน1</blockquote>',
          '<div hidden><p data-inside-hidden="true" style="color: rgb(0, 0, 0)">ซ่อน2</p></div>',
          '<pre data-hidden-mode="display">ซ่อน3</pre>',
          '<table><tbody><tr><td data-hidden-mode="visibility">ซ่อน4</td></tr></tbody></table>',
          '<div data-hidden-mode="display"><blockquote data-inside-hidden="true">ซ่อน5</blockquote></div>',
          '<blockquote data-hidden-mode="opacity">ซ่อน6</blockquote>',
          '<div data-hidden-mode="opacity"><p style="color: rgb(0, 0, 0)">ซ่อน7</p></div>',
        ].join(''),
        header: '',
        footer: '',
        margin: 'normal',
        orientation: 'portrait',
        typography: { fontSize: '16pt', lineHeight: '1.7', textAlign: 'left' },
      });

      // Offscreen measurement stage must not inherit visibility: hidden into descendants
      const css = fs.readFileSync(path.resolve(__dirname, '../src/styles/medocs-design-system.css'), 'utf8');
      const measureRule = /\.medoc-a4-measure\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
      expect(measureRule).not.toContain('visibility: hidden');
      const measureStage = createdStages.find(el => el.className?.includes('medoc-a4-measure'));
      expect(measureStage?.style).toMatchObject({ opacity: '0', visibility: 'visible' });

      // Only visible text is drawn; all hidden modes (including ancestor display:none & opacity:0) are skipped
      const drawnTexts = drawTextSpy.mock.calls.map(call => call[0]);
      expect(drawnTexts).toEqual(['อ้างอิง', 'เซลล์', 'หน้า 1 จาก 1']);

      const pageHeight = (297 * 72) / 25.4;

      // Only the visible blockquote background is filled; zero-height <hr> and hidden blocks are never drawn
      expect(drawRectSpy).toHaveBeenCalledTimes(1);
      expect(drawRectSpy.mock.calls[0][0]).toMatchObject({
        x: 30,
        y: pageHeight - 90,
        width: 300,
        height: 30,
        opacity: 1,
      });

      // 1 (blockquote left) + 1 (hr top) + 4 (td all sides) = 6 lines total
      expect(drawLineSpy).toHaveBeenCalledTimes(6);

      // 1. blockquote: left border only (x=30, from bottom y=pageHeight-90 to top y=pageHeight-60, thickness=3pt)
      expect(drawLineSpy.mock.calls[0][0]).toMatchObject({
        start: { x: 30, y: pageHeight - 90 },
        end: { x: 30, y: pageHeight - 60 },
        thickness: 3,
        opacity: 1,
      });

      // 2. hr (rect.height === 0, rect.width > 0): top border only with 0.5 alpha
      expect(drawLineSpy.mock.calls[1][0]).toMatchObject({
        start: { x: 30, y: pageHeight - 105 },
        end: { x: 330, y: pageHeight - 105 },
        thickness: 1.5,
        opacity: 0.5,
      });

      // 3-6. td: top, right, bottom, left borders (0.75pt each)
      expect(drawLineSpy.mock.calls[2][0]).toMatchObject({
        start: { x: 30, y: pageHeight - 120 },
        end: { x: 180, y: pageHeight - 120 },
        thickness: 0.75,
      });
      expect(drawLineSpy.mock.calls[3][0]).toMatchObject({
        start: { x: 180, y: pageHeight - 150 },
        end: { x: 180, y: pageHeight - 120 },
        thickness: 0.75,
      });
      expect(drawLineSpy.mock.calls[4][0]).toMatchObject({
        start: { x: 30, y: pageHeight - 150 },
        end: { x: 180, y: pageHeight - 150 },
        thickness: 0.75,
      });
      expect(drawLineSpy.mock.calls[5][0]).toMatchObject({
        start: { x: 30, y: pageHeight - 150 },
        end: { x: 30, y: pageHeight - 120 },
        thickness: 0.75,
      });

      const parsed = await PDFDocument.load(pdfBytes);
      expect(parsed.getPageCount()).toBe(1);
    } finally {
      vi.restoreAllMocks();
      globalThis.fetch = origFetch;
      (globalThis as any).getComputedStyle = origGetComputedStyle;
      (globalThis as any).NodeFilter = origNodeFilter;
    }
  });

  it('validates Page Numbering modal inputs, refreshes pages view on edits, and handles exportPdf lifecycle cleanly in WriterApp', async () => {
    const origDoc = (globalThis as any).document;
    const origWin = (globalThis as any).window;
    const origUrl = (globalThis as any).URL;

    setupMockDom();
    const mockElement = (globalThis as any).document.createElement('button');
    Object.getPrototypeOf(mockElement).focus = () => {};
    Object.getPrototypeOf(mockElement).remove = function () { this.parentNode?.removeChild?.(this); };
    (globalThis as any).window.localStorage = createMemoryStorage();

    const container = (globalThis as any).document.createElement('div');
    container.id = 'app';
    (globalThis as any).document.body.appendChild(container);

    const app = new WriterApp(container);
    try {
      app.closeStartHub();

      // Open Page Numbering modal
      container.querySelector('#btn-page-numbering').click();
      const modal = container.querySelector('#page-numbering-modal');
      expect(modal.hidden).toBe(false);

      const enabled = container.querySelector('#page-numbering-enabled');
      const hideCover = container.querySelector('#page-numbering-hide-cover');
      const startInput = container.querySelector('#page-numbering-start');
      const errorEl = container.querySelector('#page-numbering-error');

      enabled.checked = true;
      enabled.dispatchEvent({ type: 'change' });
      expect(hideCover.disabled).toBe(false);
      expect(startInput.disabled).toBe(false);

      // Invalid page start rejected
      startInput.value = '0';
      startInput.valueAsNumber = 0;
      container.querySelector('#btn-apply-page-numbering').click();
      expect(errorEl.hidden).toBe(false);
      expect(startInput.getAttribute('aria-invalid')).toBe('true');
      expect(modal.hidden).toBe(false);

      // Valid page start accepted and persisted to document
      startInput.value = '3';
      startInput.valueAsNumber = 3;
      hideCover.checked = true;
      container.querySelector('#btn-apply-page-numbering').click();
      expect(modal.hidden).toBe(true);
      expect(app.getActiveDocument().pageNumbering).toEqual({ start: 3, hideCover: true });

      // Ribbon mutation while in pages view refreshes #medoc-a4-pages
      const renderPagesSpy = vi.spyOn(PaperPagesModule, 'renderPaperPages').mockImplementation(() => []);
      container.querySelector('#medoc-paper-page').innerHTML = '<p>หน้า 123</p>';
      app.setViewMode('pages');
      expect(renderPagesSpy).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ body: expect.stringContaining('หน้า 123') }),
      );
      container.querySelector('#btn-ribbon-numerals').click();
      expect(renderPagesSpy).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ body: expect.stringContaining('หน้า ๑๒๓') }),
      );
      renderPagesSpy.mockRestore();

      // exportPdf Tauri disk failure path reaches saveToNativeDisk, restores buttons, and shows warning toast
      (globalThis as any).window.__TAURI_INTERNALS__ = {};
      const exportSpy = vi.spyOn(PaperPdfModule, 'exportPaperPdf').mockResolvedValueOnce(new Uint8Array([37, 80, 68, 70]));
      const diskSpy = vi.spyOn(app.getVaultManager(), 'saveToNativeDisk').mockResolvedValueOnce({ status: 'failed' });
      await app.exportPdf();
      expect(exportSpy).toHaveBeenCalledTimes(1);
      expect(diskSpy).toHaveBeenCalledTimes(1);
      const topPdfBtn = container.querySelector('#btn-top-pdf');
      expect(topPdfBtn.disabled).toBe(false);
      expect(topPdfBtn.hasAttribute('aria-busy')).toBe(false);
      expect(container.querySelector('#medoc-toast-stack').textContent).toContain('ส่งออก PDF ไม่สำเร็จ');
    } finally {
      vi.restoreAllMocks();
      app.destroy();
      (globalThis as any).document = origDoc;
      (globalThis as any).window = origWin;
      (globalThis as any).URL = origUrl;
    }
  });
});
