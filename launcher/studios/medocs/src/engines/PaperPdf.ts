import type { PDFDocument, PDFFont, PDFPage } from 'pdf-lib';
import { loadPaperFonts, renderPaperPages, type PaperContent } from './PaperPages.js';

const FONT_FILES = {
  regular: 'Sarabun-Regular.ttf',
  bold: 'Sarabun-Bold.ttf',
  italic: 'Sarabun-Italic.ttf',
  boldItalic: 'Sarabun-BoldItalic.ttf',
};
type FontStyle = keyof typeof FONT_FILES;

function fontStyle(style: CSSStyleDeclaration): FontStyle {
  const bold = Number(style.fontWeight) >= 600;
  const italic = style.fontStyle !== 'normal';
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
  stage.setAttribute('aria-hidden', 'true');
  container.append(stage);

  try {
    const [{ PDFDocument, rgb }, { default: fontkit }] = await Promise.all([
      import('pdf-lib'),
      import('@pdf-lib/fontkit'),
      loadPaperFonts(doc.fonts),
    ]);
    renderPaperPages(stage, content);
    const loadedImages = Array.from(stage.querySelectorAll('img'), img => img.decode());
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
    const toPoints = 72 / 96;
    const parseColor = (color: string) => {
      const [r, g, b, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
      return { color: rgb((r ?? 0) / 255, (g ?? 0) / 255, (b ?? 0) / 255), alpha };
    };

    for (const card of stage.querySelectorAll<HTMLElement>('.medoc-a4-card')) {
      const bounds = card.getBoundingClientRect();
      const [width, height] = content.orientation === 'landscape' ? [297, 210] : [210, 297];
      const page = pdf.addPage([width * 72 / 25.4, height * 72 / 25.4]);
      const box = (rect: DOMRect) => ({
        x: (rect.left - bounds.left) * toPoints,
        y: page.getHeight() - (rect.bottom - bounds.top) * toPoints,
        width: rect.width * toPoints,
        height: rect.height * toPoints,
      });
      drawBlockStyles(card, page, box, parseColor);
      for (const image of card.querySelectorAll('img')) {
        const rect = image.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const embedded = await embedImage(pdf, image);
        const position = box(rect);
        const fit = embedded.scaleToFit(position.width, position.height);
        page.drawImage(embedded, {
          x: position.x + (position.width - fit.width) / 2,
          y: position.y + (position.height - fit.height) / 2,
          ...fit,
        });
      }

      const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      let currentFont: PDFFont | undefined;
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        if (!node.data.trim() || !node.parentElement) continue;
        const style = getComputedStyle(node.parentElement);
        const font = await getFont(fontStyle(style));
        const size = parseFloat(style.fontSize);
        metrics.font = `${style.fontStyle} ${style.fontWeight} ${size}px "meDocs Sarabun"`;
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
            y: page.getHeight() - (line.rect.top - bounds.top + ascent) * toPoints,
            size: size * toPoints,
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

function drawBlockStyles(
  card: HTMLElement,
  page: PDFPage,
  box: (rect: DOMRect) => { x: number; y: number; width: number; height: number },
  parseColor: (color: string) => { color: import('pdf-lib').RGB; alpha: number },
): void {
  for (const element of card.querySelectorAll('th, td, hr, pre, blockquote, [style]')) {
    const style = getComputedStyle(element);
    const rect = box(element.getBoundingClientRect());
    if (!rect.width || !rect.height) continue;
    const fill = parseColor(style.backgroundColor);
    const border = parseColor(style.borderTopColor);
    const thickness = parseFloat(style.borderTopWidth) * 0.75;
    if (fill.alpha > 0) page.drawRectangle({ ...rect, color: fill.color, opacity: fill.alpha });
    if (thickness > 0 && border.alpha > 0) {
      page.drawRectangle({ ...rect, borderColor: border.color, borderWidth: thickness });
    }
  }
}
