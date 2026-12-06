import type { PDFDocument, PDFFont, PDFPage } from 'pdf-lib';
import { loadPaperFonts, renderPaperPages, type PaperContent } from './PaperPages.js';

const TO_POINTS = 72 / 96;
const FONT_FILES = {
  regular: 'Sarabun-Regular.ttf',
  bold: 'Sarabun-Bold.ttf',
  italic: 'Sarabun-Italic.ttf',
  boldItalic: 'Sarabun-BoldItalic.ttf',
};
type FontStyle = keyof typeof FONT_FILES;

function fontStyle(style: CSSStyleDeclaration): FontStyle {
  const weight = String(style.fontWeight || '').toLowerCase();
  const bold = weight === 'bold' || weight === 'bolder' || Number(weight) >= 600;
  const slant = String(style.fontStyle || '').toLowerCase();
  const italic = slant === 'italic' || slant === 'oblique';
  return bold ? italic ? 'boldItalic' : 'bold' : italic ? 'italic' : 'regular';
}

const graphemes = new Intl.Segmenter('th', { granularity: 'grapheme' });

function* textLines(node: Text): Generator<{ text: string; rect: DOMRect }> {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  const visibleRects = () => Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
  const initial = visibleRects();
  if (initial.length <= 1) {
    if (initial[0]) yield { text: node.data, rect: initial[0] };
    return;
  }

  const ends = Array.from(graphemes.segment(node.data), part => part.index + part.segment.length);
  let start = 0;
  let offset = 0;
  while (start < ends.length) {
    range.setStart(node, offset);
    let low = start;
    let high = ends.length - 1;
    let best = start;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      range.setEnd(node, ends[middle]);
      if (visibleRects().length <= 1) {
        best = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    range.setEnd(node, ends[best]);
    const [rect] = visibleRects();
    if (rect) yield { text: node.data.slice(offset, ends[best]), rect };
    offset = ends[best];
    start = best + 1;
  }
}

async function embedImage(pdf: PDFDocument, image: HTMLImageElement) {
  const encode = (source: HTMLImageElement) => {
    const canvas = source.ownerDocument.createElement('canvas');
    canvas.width = source.naturalWidth;
    canvas.height = source.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvas.width || !canvas.height) throw new Error('Image not loaded');
    ctx.drawImage(source, 0, 0);
    return canvas.toDataURL('image/png');
  };
  try {
    return pdf.embedPng(encode(image));
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'SecurityError') throw error;
    const crossOrigin = image.ownerDocument.createElement('img');
    crossOrigin.crossOrigin = 'anonymous';
    crossOrigin.src = image.currentSrc;
    await crossOrigin.decode();
    return pdf.embedPng(encode(crossOrigin));
  }
}

export async function exportPaperPdf(container: HTMLElement, title: string, content: PaperContent): Promise<Uint8Array> {
  const doc = container.ownerDocument;
  const stage = doc.createElement('div');
  stage.className = 'medoc-a4-stack medoc-a4-measure';
  stage.style.opacity = '0';
  stage.style.visibility = 'visible';
  stage.setAttribute('aria-hidden', 'true');
  container.append(stage);

  try {
    const [{ PDFDocument, rgb }, { default: fontkit }] = await Promise.all([
      import('pdf-lib'),
      import('@pdf-lib/fontkit'),
      loadPaperFonts(doc.fonts),
    ]);
    renderPaperPages(stage, content);
    const loadedImages = Array.from(stage.querySelectorAll('img'), img =>
      typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve(),
    );
    if (loadedImages.length) {
      await Promise.all(loadedImages);
      renderPaperPages(stage, content);
    }
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    pdf.setTitle(title);
    pdf.setCreator('meDocs Studio');
    const fonts = new Map<FontStyle, PDFFont>();
    async function getFont(style: FontStyle): Promise<PDFFont> {
      const cached = fonts.get(style);
      if (cached) return cached;
      const response = await fetch(new URL(`fonts/${FONT_FILES[style]}`, doc.baseURI));
      if (!response.ok) throw new Error('Sarabun font is unavailable');
      // The default ccmp substitutes Thai sara am into two glyphs. Keep the
      // encoded characters intact so PDF readers copy the original Thai text.
      const font = await pdf.embedFont(await response.arrayBuffer(), { subset: true, features: { ccmp: false } });
      fonts.set(style, font);
      return font;
    }

    const canvas = doc.createElement('canvas');
    const metrics = canvas.getContext('2d');
    if (!metrics) throw new Error('Text measurement is unavailable');
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    const parseColor = (color: string) => {
      const match = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(
        (color || '').trim(),
      );
      if (!match) return { color: rgb(0, 0, 0), alpha: 0 };
      const [, r, g, b, a] = match;
      const red = Number(r);
      const green = Number(g);
      const blue = Number(b);
      const alpha = a === undefined ? 1 : Number(a);
      if (![red, green, blue, alpha].every(Number.isFinite)) {
        return { color: rgb(0, 0, 0), alpha: 0 };
      }
      return {
        color: rgb(clamp(red / 255), clamp(green / 255), clamp(blue / 255)),
        alpha: clamp(alpha),
      };
    };

    for (const card of stage.querySelectorAll<HTMLElement>('.medoc-a4-card')) {
      const bounds = card.getBoundingClientRect();
      const [width, height] = content.orientation === 'landscape' ? [297, 210] : [210, 297];
      const page = pdf.addPage([width * 72 / 25.4, height * 72 / 25.4]);
      const box = (rect: DOMRect) => ({
        x: (rect.left - bounds.left) * TO_POINTS,
        y: page.getHeight() - (rect.bottom - bounds.top) * TO_POINTS,
        width: rect.width * TO_POINTS,
        height: rect.height * TO_POINTS,
      });
      drawBlockStyles(card, page, box, parseColor);
      for (const image of card.querySelectorAll('img')) {
        if (isHiddenInCard(image, card)) continue;
        const rect = image.getBoundingClientRect();
        if (!rect.width || !rect.height || !image.naturalWidth || !image.naturalHeight) continue;
        try {
          const embedded = await embedImage(pdf, image);
          const position = box(rect);
          const fit = embedded.scaleToFit(position.width, position.height);
          page.drawImage(embedded, {
            x: position.x + (position.width - fit.width) / 2,
            y: position.y + (position.height - fit.height) / 2,
            ...fit,
          });
        } catch {
          // Skip unreadable or offline external images without aborting PDF export
        }
      }

      const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      let currentFont: PDFFont | undefined;
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        const parent = node.parentElement;
        if (!node.data.trim() || !parent) continue;
        if (parent.closest?.('.katex-mathml') || isHiddenInCard(parent, card)) continue;
        const style = getComputedStyle(parent);
        const font = await getFont(fontStyle(style));
        const size = parseFloat(style.fontSize) || 16;
        metrics.font = `${style.fontStyle || 'normal'} ${style.fontWeight || '400'} ${size}px "meDocs Sarabun"`;
        const ascent = metrics.measureText('ทดสอบABC').fontBoundingBoxAscent ?? size * 0.8;
        for (const line of textLines(node)) {
          const text = line.text.replace(/[\u200b\u00ad]/g, '').replace(/[\r\n\t]/g, ' ');
          if (!text.trim()) continue;
          const position = box(line.rect);
          if (currentFont !== font) {
            page.setFont(font);
            currentFont = font;
          }
          page.drawText(text, {
            x: position.x,
            y: page.getHeight() - (line.rect.top - bounds.top + ascent) * TO_POINTS,
            size: size * TO_POINTS,
            color: parseColor(style.color).color,
          });
        }
      }
    }
    return await pdf.save();
  } finally {
    stage.remove();
  }
}

function isHiddenInCard(element: Element, card: HTMLElement): boolean {
  if (element.closest?.('[hidden]')) return true;
  const style = getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) <= 0) return true;
  let cur = element.parentElement;
  while (cur && cur !== card) {
    const ancestorStyle = getComputedStyle(cur);
    if (ancestorStyle.display === 'none' || parseFloat(ancestorStyle.opacity) <= 0) return true;
    cur = cur.parentElement;
  }
  return false;
}

function drawBlockStyles(
  card: HTMLElement,
  page: PDFPage,
  box: (rect: DOMRect) => { x: number; y: number; width: number; height: number },
  parseColor: (color: string) => { color: import('pdf-lib').RGB; alpha: number },
): void {
  for (const element of card.querySelectorAll('th, td, hr, pre, blockquote, [style]')) {
    if (isHiddenInCard(element, card)) continue;
    const style = getComputedStyle(element);
    const rect = box(element.getBoundingClientRect());
    if (rect.width <= 0 && rect.height <= 0) continue;
    const fill = parseColor(style.backgroundColor);
    if (rect.width > 0 && rect.height > 0 && fill.alpha > 0) {
      page.drawRectangle({ ...rect, color: fill.color, opacity: fill.alpha });
    }
    const sides = [
      {
        span: rect.width > 0,
        width: style.borderTopWidth,
        color: style.borderTopColor,
        borderStyle: style.borderTopStyle,
        start: { x: rect.x, y: rect.y + rect.height },
        end: { x: rect.x + rect.width, y: rect.y + rect.height },
      },
      {
        span: rect.height > 0,
        width: style.borderRightWidth,
        color: style.borderRightColor,
        borderStyle: style.borderRightStyle,
        start: { x: rect.x + rect.width, y: rect.y },
        end: { x: rect.x + rect.width, y: rect.y + rect.height },
      },
      {
        span: rect.width > 0,
        width: style.borderBottomWidth,
        color: style.borderBottomColor,
        borderStyle: style.borderBottomStyle,
        start: { x: rect.x, y: rect.y },
        end: { x: rect.x + rect.width, y: rect.y },
      },
      {
        span: rect.height > 0,
        width: style.borderLeftWidth,
        color: style.borderLeftColor,
        borderStyle: style.borderLeftStyle,
        start: { x: rect.x, y: rect.y },
        end: { x: rect.x, y: rect.y + rect.height },
      },
    ];
    for (const side of sides) {
      if (!side.span || side.borderStyle === 'none' || side.borderStyle === 'hidden') continue;
      const thickness = parseFloat(side.width || '0') * TO_POINTS;
      if (!(thickness > 0)) continue;
      const border = parseColor(side.color || '');
      if (!(border.alpha > 0)) continue;
      page.drawLine({
        start: side.start,
        end: side.end,
        thickness,
        color: border.color,
        opacity: border.alpha,
      });
    }
  }
}
