import { PAGE_FIELD_SELECTOR, wordSectionStart, type FirstPageParts, type PageNumbering } from './PageNumbering.js';

export type PaperMargin = 'normal' | 'narrow' | 'wide';
export type PaperOrientation = 'portrait' | 'landscape';

export interface PaperContent {
  body: string;
  header: string;
  footer: string;
  margin: PaperMargin;
  orientation: PaperOrientation;
  firstPage?: FirstPageParts;
  pageNumbering?: PageNumbering | null;
  typography: Pick<CSSStyleDeclaration, 'fontSize' | 'lineHeight' | 'textAlign'>;
}

const PAGE_BREAK = '.medoc-page-break, [data-page-break="true"]';
const graphemes = new Intl.Segmenter('th', { granularity: 'grapheme' });
const words = new Intl.Segmenter('th', { granularity: 'word' });

export async function loadPaperFonts(fonts: FontFaceSet): Promise<void> {
  await Promise.all(['400', '700', 'italic 400', 'italic 700'].map(style =>
    fonts.load(`${style} 16pt "meDocs Sarabun"`, 'ตัวอย่างภาษาไทย ABC'),
  ));
}

function splitAtManualBreaks(source: HTMLElement): DocumentFragment[] {
  const range = source.ownerDocument.createRange();
  range.selectNodeContents(source);
  const blocks: DocumentFragment[] = [];
  for (const marker of source.querySelectorAll(PAGE_BREAK)) {
    range.setEndBefore(marker);
    blocks.push(range.cloneContents());
    range.setStartAfter(marker);
  }
  range.setEnd(source, source.childNodes.length);
  blocks.push(range.cloneContents());
  return blocks;
}

type SplitPoint = { node: Node; offset: number; boundary: 'block' | 'word' | 'grapheme' };

function splitPoints(block: Node): SplitPoint[] {
  const points: SplitPoint[] = [];
  function collect(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      const wordEnds = new Set(Array.from(words.segment(text), part => part.index + part.segment.length));
      for (const part of graphemes.segment(text)) {
        const offset = part.index + part.segment.length;
        points.push({ node, offset, boundary: wordEnds.has(offset) ? 'word' : 'grapheme' });
      }
      return;
    }
    for (const child of node.childNodes) collect(child);
    if (node instanceof Element && node.matches('br, img, hr, tr, li, p') && node.parentNode) {
      points.push({
        node: node.parentNode,
        offset: Array.from(node.parentNode.childNodes).indexOf(node as ChildNode) + 1,
        boundary: 'block',
      });
    }
  }
  collect(block);
  return points;
}

function splitBlock(block: Node, body: HTMLElement): DocumentFragment | null {
  const source = body.ownerDocument.createElement('div');
  source.append(block);
  const previous = Array.from(body.childNodes);
  const range = body.ownerDocument.createRange();
  const points = splitPoints(source).slice(0, -1);
  const renderPrefix = (point: SplitPoint) => {
    range.setStart(source, 0);
    range.setEnd(point.node, point.offset);
    body.replaceChildren(...previous, range.cloneContents());
  };
  const findFit = (candidates: SplitPoint[]) => {
    let left = 0;
    let right = candidates.length - 1;
    let best: SplitPoint | undefined;
    while (left <= right) {
      const middle = Math.floor((left + right) / 2);
      renderPrefix(candidates[middle]);
      if (body.scrollHeight <= body.clientHeight + 1) {
        best = candidates[middle];
        left = middle + 1;
      } else {
        right = middle - 1;
      }
    }
    return best;
  };
  const best = findFit(points.filter(point => point.boundary === 'block'))
    ?? findFit(points.filter(point => point.boundary === 'word'))
    ?? findFit(points);
  if (!best) {
    body.replaceChildren(...previous, block);
    return null;
  }
  renderPrefix(best);
  range.setEnd(source, source.childNodes.length);
  range.setStart(best.node, best.offset);
  return range.cloneContents();
}

function hasVisibleContent(node: Node | null): boolean {
  if (!node) return false;
  if (node.nodeType === Node.TEXT_NODE) return Boolean(node.textContent?.trim());
  if (node instanceof Element && node.matches('img, hr, table, svg, canvas')) return true;
  for (const child of node.childNodes) {
    if (hasVisibleContent(child)) return true;
  }
  return false;
}

export function renderPaperPages(target: HTMLElement, content: PaperContent): HTMLElement[] {
  const doc = target.ownerDocument;
  const source = doc.createElement('div');
  source.innerHTML = content.body;
  target.replaceChildren();
  const pages: HTMLElement[] = [];

  function addPage(): HTMLElement {
    const page = doc.createElement('article');
    page.className = 'medoc-a4-card';
    page.dataset.margin = content.margin;
    page.dataset.orientation = content.orientation;
    page.innerHTML = '<header class="medoc-a4-header"></header><div class="medoc-paper-page medoc-a4-body"></div>'
      + '<footer class="medoc-a4-footer"></footer><div class="medoc-a4-number"></div>';
    const isFirst = pages.length === 0;
    page.querySelector('header')!.innerHTML = isFirst ? content.firstPage?.headerHtml ?? content.header : content.header;
    page.querySelector('footer')!.innerHTML = isFirst ? content.firstPage?.footerHtml ?? content.footer : content.footer;
    const settings = content.pageNumbering;
    if (settings !== undefined) {
      const number = settings && !(isFirst && settings.hideCover) ? wordSectionStart(settings) + pages.length : undefined;
      const fields = page.querySelectorAll(PAGE_FIELD_SELECTOR);
      for (const field of fields) {
        if (number === undefined) field.remove();
        else field.textContent = String(number);
      }
      if (number !== undefined && !fields.length) page.querySelector('.medoc-a4-number')!.textContent = String(number);
    }
    target.append(page);
    pages.push(page);
    const body = page.querySelector<HTMLElement>('.medoc-a4-body')!;
    Object.assign(body.style, content.typography);
    return body;
  }

  for (const section of splitAtManualBreaks(source)) {
    let body = addPage();
    const queue = Array.from(section.childNodes).filter(node => node.nodeType !== Node.TEXT_NODE || node.textContent?.trim());
    for (const item of queue) {
      let block: Node = item;
      const occupied = body.hasChildNodes();
      body.append(block);
      if (body.scrollHeight <= body.clientHeight + 1) continue;
      if (occupied && block instanceof HTMLElement && block.offsetHeight <= body.clientHeight) {
        body = addPage();
        body.append(block);
      }
      while (body.scrollHeight > body.clientHeight + 1 && body.clientHeight > 0) {
        const remainder = splitBlock(block, body);
        if (!hasVisibleContent(remainder)) {
          if (body.childNodes.length > 1 && !remainder) {
            body = addPage();
            body.append(block);
            continue;
          }
          const scale = body.clientHeight / body.scrollHeight;
          if (block.parentNode === body && block instanceof HTMLElement && scale < 1) block.style.zoom = String(scale);
          break;
        }
        body = addPage();
        if (remainder!.childNodes.length === 1) {
          block = remainder!.firstChild!;
        } else {
          const wrapper = doc.createElement('div');
          wrapper.append(remainder!);
          block = wrapper;
        }
        body.append(block);
      }
    }
  }

  pages.forEach((page, i) => {
    const label = `หน้า ${i + 1} จาก ${pages.length}`;
    page.setAttribute('aria-label', label);
    if (content.pageNumbering === undefined) page.querySelector('.medoc-a4-number')!.textContent = label;
  });
  return pages;
}

export function watchPaperImages(target: HTMLElement, layout: () => void): void {
  for (const img of target.querySelectorAll('img')) {
    if (!img.complete) img.addEventListener('load', layout, { once: true });
  }
}
