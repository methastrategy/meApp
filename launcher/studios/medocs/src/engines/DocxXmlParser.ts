/**
 * @file DocxXmlParser.ts
 * Pure-TypeScript OpenXML (.docx) Parser for meDocs Studio
 * Works identically in Browser and Node without DOMParser.
 */

import type JSZip from 'jszip';
import { decodeXmlEntities, escapeHtmlAttr, sanitizeDocumentHtml } from './HtmlSanitizer.js';
import { hasPageField, isPageNumberStart, PAGE_FIELD_HTML, type FirstPageParts, type PageNumbering } from './PageNumbering.js';

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

export interface ParsedDocxResult {
  html: string;
  margin?: 'normal' | 'narrow' | 'wide';
  orientation?: 'portrait' | 'landscape';
  title?: string;
  headerHtml?: string;
  footerHtml?: string;
  firstPage?: FirstPageParts;
  pageNumbering?: PageNumbering | null;
}

interface RelEntry {
  id: string;
  type: string;
  target: string;
  targetMode?: string;
}

interface ParseContext {
  zip: JSZip;
  rels: Map<string, RelEntry>;
  numberingMap: Map<string, 'ul' | 'ol'>;
  mediaCache: Map<string, string>;
}

const TEXT_NODE_TAG = '#text';

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function isNameChar(ch: string): boolean {
  return !isWhitespace(ch) && ch !== '>' && ch !== '/' && ch !== '=';
}

/**
 * Pure-TS lightweight XML tree parser supporting declarations, comments, CDATA,
 * single/double-quoted attributes, self-closing tags, and exact whitespace preservation.
 */
export function parseXml(xml: string): XmlNode[] {
  const rootChildren: XmlNode[] = [];
  const stack: XmlNode[] = [];
  const len = xml.length;
  let i = 0;

  const currentChildren = (): XmlNode[] =>
    stack.length > 0 ? stack[stack.length - 1].children : rootChildren;

  while (i < len) {
    if (xml[i] === '<') {
      // Comment: <!-- ... -->
      if (xml.startsWith('<!--', i)) {
        const end = xml.indexOf('-->', i + 4);
        i = end === -1 ? len : end + 3;
        continue;
      }

      // CDATA: <![CDATA[ ... ]]>
      if (xml.startsWith('<![CDATA[', i)) {
        const end = xml.indexOf(']]>', i + 9);
        const raw = end === -1 ? xml.slice(i + 9) : xml.slice(i + 9, end);
        if (raw.length > 0) {
          currentChildren().push({ tag: TEXT_NODE_TAG, attrs: {}, children: [], text: raw });
        }
        i = end === -1 ? len : end + 3;
        continue;
      }

      // Processing instruction: <? ... ?>
      if (xml.startsWith('<?', i)) {
        const end = xml.indexOf('?>', i + 2);
        i = end === -1 ? len : end + 2;
        continue;
      }

      // DOCTYPE or other declaration: <! ... >
      if (xml.startsWith('<!', i)) {
        const end = xml.indexOf('>', i + 2);
        i = end === -1 ? len : end + 1;
        continue;
      }

      // Closing tag: </tag>
      if (xml[i + 1] === '/') {
        const closeEnd = xml.indexOf('>', i + 2);
        if (closeEnd === -1) break;
        const closeTag = xml.slice(i + 2, closeEnd).trim();
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s].tag === closeTag) {
            stack.length = s;
            break;
          }
        }
        i = closeEnd + 1;
        continue;
      }

      // Opening or self-closing tag
      i += 1;
      while (i < len && isWhitespace(xml[i])) i++;
      const tagStart = i;
      while (i < len && isNameChar(xml[i])) i++;
      const tag = xml.slice(tagStart, i);
      if (!tag) {
        i++;
        continue;
      }

      const attrs: Record<string, string> = {};
      let selfClosing = false;

      while (i < len) {
        while (i < len && isWhitespace(xml[i])) i++;
        if (i >= len) break;

        if (xml[i] === '/' && xml[i + 1] === '>') {
          selfClosing = true;
          i += 2;
          break;
        }
        if (xml[i] === '>') {
          i += 1;
          break;
        }

        const attrStart = i;
        while (i < len && isNameChar(xml[i])) i++;
        const attrName = xml.slice(attrStart, i);
        if (!attrName) {
          i++;
          continue;
        }

        while (i < len && isWhitespace(xml[i])) i++;
        let attrVal = '';
        if (xml[i] === '=') {
          i++;
          while (i < len && isWhitespace(xml[i])) i++;
          const quote = xml[i];
          if (quote === '"' || quote === "'") {
            i++;
            const valStart = i;
            while (i < len && xml[i] !== quote) i++;
            attrVal = decodeXmlEntities(xml.slice(valStart, i));
            if (xml[i] === quote) i++;
          } else {
            const valStart = i;
            while (i < len && !isWhitespace(xml[i]) && xml[i] !== '>' && xml[i] !== '/') i++;
            attrVal = decodeXmlEntities(xml.slice(valStart, i));
          }
        }
        attrs[attrName] = attrVal;
      }

      const node: XmlNode = { tag, attrs, children: [], text: '' };
      currentChildren().push(node);
      if (!selfClosing) {
        stack.push(node);
      }
    } else {
      const nextTag = xml.indexOf('<', i);
      const rawText = nextTag === -1 ? xml.slice(i) : xml.slice(i, nextTag);
      if (rawText.length > 0) {
        currentChildren().push({
          tag: TEXT_NODE_TAG,
          attrs: {},
          children: [],
          text: decodeXmlEntities(rawText),
        });
      }
      i = nextTag === -1 ? len : nextTag;
    }
  }

  return rootChildren;
}

function findChild(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  return node?.children.find(c => c.tag === tag);
}

function findChildren(node: XmlNode | undefined, tag: string): XmlNode[] {
  return node ? node.children.filter(c => c.tag === tag) : [];
}

function findDescendant(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  if (!node) return undefined;
  for (const child of node.children) {
    if (child.tag === tag) return child;
    const found = findDescendant(child, tag);
    if (found) return found;
  }
  return undefined;
}

function getExactText(node: XmlNode): string {
  let out = '';
  for (const child of node.children) {
    if (child.tag === TEXT_NODE_TAG) {
      out += child.text;
    } else {
      out += getExactText(child);
    }
  }
  return out;
}

function isOoxmlToggleOn(rPr: XmlNode | undefined, tagName: string): boolean {
  const el = findChild(rPr, tagName);
  if (!el) return false;
  const val = el.attrs['w:val'] ?? el.attrs['val'];
  if (val === undefined) return true;
  const norm = val.trim().toLowerCase();
  return norm !== '0' && norm !== 'false' && norm !== 'off' && norm !== 'none';
}

function parseRelationships(relsXml: string | undefined): Map<string, RelEntry> {
  const map = new Map<string, RelEntry>();
  if (!relsXml) return map;

  const nodes = parseXml(relsXml);
  const root = nodes.find(n => n.tag === 'Relationships' || n.tag.endsWith(':Relationships'));
  if (!root) return map;

  for (const child of root.children) {
    if (child.tag === 'Relationship' || child.tag.endsWith(':Relationship')) {
      const id = child.attrs['Id'] || '';
      const type = child.attrs['Type'] || '';
      const target = child.attrs['Target'] || '';
      const targetMode = child.attrs['TargetMode'];
      if (id && target) {
        map.set(id, { id, type, target, targetMode });
      }
    }
  }
  return map;
}

function resolveWordTargetPath(target: string): string {
  const cleaned = target.replace(/^\/+/, '');
  if (cleaned.startsWith('word/')) return cleaned;
  if (cleaned.startsWith('../')) return cleaned.replace(/^\.\.\//, '');
  return `word/${cleaned}`;
}

function parseNumberingMap(numberingXml: string | undefined): Map<string, 'ul' | 'ol'> {
  const numMap = new Map<string, 'ul' | 'ol'>();
  if (!numberingXml) return numMap;

  const nodes = parseXml(numberingXml);
  const root = nodes.find(n => n.tag === 'w:numbering');
  if (!root) return numMap;

  const abstractFormats = new Map<string, 'ul' | 'ol'>();

  for (const child of root.children) {
    if (child.tag === 'w:abstractNum') {
      const absId = child.attrs['w:abstractNumId'];
      if (!absId) continue;
      const lvls = findChildren(child, 'w:lvl');
      const lvl0 = lvls.find(l => l.attrs['w:ilvl'] === '0') || lvls[0];
      const numFmtNode = findChild(lvl0, 'w:numFmt');
      const numFmt = (numFmtNode?.attrs['w:val'] || '').toLowerCase();
      abstractFormats.set(absId, numFmt === 'bullet' ? 'ul' : 'ol');
    }
  }

  for (const child of root.children) {
    if (child.tag === 'w:num') {
      const numId = child.attrs['w:numId'];
      if (!numId) continue;
      const absRef = findChild(child, 'w:abstractNumId');
      const absId = absRef?.attrs['w:val'];
      const lvlOverride = findChild(child, 'w:lvlOverride');
      const overrideFmt = findChild(findChild(lvlOverride, 'w:lvl'), 'w:numFmt')?.attrs['w:val']?.toLowerCase();
      if (overrideFmt) {
        numMap.set(numId, overrideFmt === 'bullet' ? 'ul' : 'ol');
      } else if (absId && abstractFormats.has(absId)) {
        numMap.set(numId, abstractFormats.get(absId)!);
      }
    }
  }

  return numMap;
}

async function resolveImageHtml(
  rId: string,
  altText: string,
  widthPx: number | undefined,
  ctx: ParseContext
): Promise<string> {
  const rel = ctx.rels.get(rId);
  if (!rel || rel.targetMode === 'External') return '';

  const zipPath = resolveWordTargetPath(rel.target);
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(zipPath);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  const mime = MIME_BY_EXT[ext];
  if (!mime) return '';

  let dataUri = ctx.mediaCache.get(zipPath);
  if (!dataUri) {
    const file = ctx.zip.file(zipPath);
    if (!file) return '';
    const base64 = await file.async('base64');
    dataUri = `data:${mime};base64,${base64}`;
    ctx.mediaCache.set(zipPath, dataUri);
  }

  const widthAttr = widthPx && widthPx > 0 ? ` width="${Math.round(widthPx)}"` : '';
  const altAttr = escapeHtmlAttr(altText || 'embedded image');
  return `<img src="${dataUri}" alt="${altAttr}"${widthAttr} style="max-width: 100%;" />`;
}

function isSafeLinkUrl(url: string): boolean {
  const normalized = url.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith('javascript:') || normalized.startsWith('vbscript:') || normalized.startsWith('data:')) {
    return false;
  }
  return true;
}

function sanitizeFontName(font: string): string {
  return font.replace(/["';<>]/g, '').trim();
}

function buildRunStyleAttr(rPr: XmlNode | undefined): string {
  if (!rPr) return '';
  const styles: string[] = [];

  const colorVal = findChild(rPr, 'w:color')?.attrs['w:val'];
  if (colorVal && colorVal.toLowerCase() !== 'auto' && /^[0-9a-fA-F]{3,6}$/.test(colorVal)) {
    styles.push(`color: #${colorVal}`);
  }

  const szVal = findChild(rPr, 'w:sz')?.attrs['w:val'] || findChild(rPr, 'w:szCs')?.attrs['w:val'];
  if (szVal) {
    const halfPts = parseInt(szVal, 10);
    if (!Number.isNaN(halfPts) && halfPts > 0) {
      styles.push(`font-size: ${halfPts / 2}pt`);
    }
  }

  const rFonts = findChild(rPr, 'w:rFonts');
  if (rFonts) {
    const fontRaw = rFonts.attrs['w:cs'] || rFonts.attrs['w:ascii'] || rFonts.attrs['w:hAnsi'];
    const cleanFont = fontRaw ? sanitizeFontName(fontRaw) : '';
    if (cleanFont) {
      styles.push(`font-family: '${cleanFont}', sans-serif`);
    }
  }

  return styles.length > 0 ? `${styles.join('; ')};` : '';
}

interface RunExtractionResult {
  html: string;
  hasPageBreak: boolean;
}

async function extractRunHtml(rNode: XmlNode, ctx: ParseContext): Promise<RunExtractionResult> {
  const rPr = findChild(rNode, 'w:rPr');
  const isBold = isOoxmlToggleOn(rPr, 'w:b');
  const isItalic = isOoxmlToggleOn(rPr, 'w:i');
  const isUnderline = isOoxmlToggleOn(rPr, 'w:u');
  const isStrike = isOoxmlToggleOn(rPr, 'w:strike');
  const vertAlign = (findChild(rPr, 'w:vertAlign')?.attrs['w:val'] || '').toLowerCase();
  const isSub = vertAlign === 'subscript';
  const isSup = vertAlign === 'superscript';
  const spanStyle = buildRunStyleAttr(rPr);

  let inlineParts = '';
  let hasPageBreak = false;

  const processChild = async (child: XmlNode): Promise<void> => {
    if (child.tag === 'w:t') {
      const rawText = getExactText(child);
      if (rawText) {
        inlineParts += escapeHtmlText(rawText);
      }
    } else if (child.tag === 'w:br') {
      const brType = (child.attrs['w:type'] || '').toLowerCase();
      if (brType === 'page') {
        hasPageBreak = true;
      } else {
        inlineParts += '<br>';
      }
    } else if (child.tag === 'w:tab') {
      inlineParts += ' ';
    } else if (child.tag === 'w:drawing') {
      const blip = findDescendant(child, 'a:blip');
      const rId = blip?.attrs['r:embed'] || blip?.attrs['r:link'];
      if (rId) {
        const extent = findDescendant(child, 'wp:extent');
        const cx = extent?.attrs['cx'] ? parseInt(extent.attrs['cx'], 10) : NaN;
        const widthPx = !Number.isNaN(cx) && cx > 0 ? cx / 9525 : undefined;
        const cNvPr = findDescendant(child, 'pic:cNvPr') || findDescendant(child, 'wp:docPr');
        const alt = cNvPr?.attrs['descr'] || cNvPr?.attrs['name'] || '';
        inlineParts += await resolveImageHtml(rId, alt, widthPx, ctx);
      }
    } else if (child.tag === 'w:pict') {
      const imageData = findDescendant(child, 'v:imagedata');
      const rId = imageData?.attrs['r:id'] || imageData?.attrs['o:relid'];
      if (rId) {
        inlineParts += await resolveImageHtml(rId, imageData?.attrs['o:title'] || '', undefined, ctx);
      }
    } else if (child.tag === 'mc:AlternateContent') {
      const choice = findChild(child, 'mc:Choice');
      if (choice) {
        const before = inlineParts.length;
        for (const c of choice.children) await processChild(c);
        if (inlineParts.length === before) {
          const fallback = findChild(child, 'mc:Fallback');
          if (fallback) {
            for (const c of fallback.children) await processChild(c);
          }
        }
      }
    }
  };

  for (const child of rNode.children) {
    if (child.tag === 'w:rPr') continue;
    await processChild(child);
  }

  if (!inlineParts) {
    return { html: '', hasPageBreak };
  }

  // Only wrap text runs in inline formatting (avoid wrapping standalone <img>/<br> if no text)
  const hasOnlyMediaOrBr = /^(\s*<img\b[^>]*>\s*|<br>\s*)+$/i.test(inlineParts);
  if (hasOnlyMediaOrBr) {
    return { html: inlineParts, hasPageBreak };
  }

  let formatted = inlineParts;
  if (isSub) formatted = `<sub>${formatted}</sub>`;
  if (isSup) formatted = `<sup>${formatted}</sup>`;
  if (isStrike) formatted = `<del>${formatted}</del>`;
  if (isUnderline) formatted = `<u>${formatted}</u>`;
  if (isItalic) formatted = `<em>${formatted}</em>`;
  if (isBold) formatted = `<strong>${formatted}</strong>`;
  if (spanStyle) formatted = `<span style="${escapeHtmlAttr(spanStyle)}">${formatted}</span>`;

  return { html: formatted, hasPageBreak };
}

async function extractParagraphInlineContent(pNode: XmlNode, ctx: ParseContext): Promise<RunExtractionResult> {
  let html = '';
  let hasPageBreak = false;

  const walkInlineContainer = async (container: XmlNode): Promise<void> => {
    for (const child of container.children) {
      if (child.tag === 'medocs:page') {
        html += PAGE_FIELD_HTML;
      } else if (child.tag === 'w:r') {
        const res = await extractRunHtml(child, ctx);
        if (res.hasPageBreak) hasPageBreak = true;
        html += res.html;
      } else if (child.tag === 'w:hyperlink') {
        const rId = child.attrs['r:id'];
        const rel = rId ? ctx.rels.get(rId) : undefined;
        let linkInner = '';
        for (const hChild of child.children) {
          if (hChild.tag === 'w:r') {
            const res = await extractRunHtml(hChild, ctx);
            if (res.hasPageBreak) hasPageBreak = true;
            linkInner += res.html;
          }
        }
        if (linkInner) {
          if (rel?.target && isSafeLinkUrl(rel.target)) {
            html += `<a href="${escapeHtmlAttr(rel.target)}" target="_blank" rel="noopener noreferrer">${linkInner}</a>`;
          } else {
            html += linkInner;
          }
        }
      } else if (child.tag === 'w:ins' || child.tag === 'w:smartTag' || child.tag === 'w:fldSimple') {
        await walkInlineContainer(child);
      } else if (child.tag === 'w:sdt') {
        const sdtContent = findChild(child, 'w:sdtContent');
        if (sdtContent) await walkInlineContainer(sdtContent);
      }
    }
  };

  await walkInlineContainer(pNode);
  return { html, hasPageBreak };
}

function getParagraphAlignStyle(pPr: XmlNode | undefined): string {
  const jcVal = (findChild(pPr, 'w:jc')?.attrs['w:val'] || '').toLowerCase();
  switch (jcVal) {
    case 'center':
      return ' style="text-align: center;"';
    case 'right':
    case 'end':
      return ' style="text-align: right;"';
    case 'both':
      return ' style="text-align: justify;"';
    case 'distribute':
      return ' style="text-align: justify; text-justify: inter-cluster;"';
    case 'left':
    case 'start':
      return ' style="text-align: left;"';
    default:
      return '';
  }
}

const PAGE_BREAK_HTML =
  '<div class="medoc-page-break" data-page-break="true" style="page-break-after: always; border-top: 2px dashed #9ca3af; margin: 24px 0; text-align: center; color: #6b7280; font-size: 11px;">[ตัวแบ่งหน้ากระดาษ A4]</div><p><br></p>';

async function convertTableNodeToHtml(tblNode: XmlNode, ctx: ParseContext): Promise<string> {
  const trNodes: XmlNode[] = [];
  for (const child of tblNode.children) {
    if (child.tag === 'w:tr') {
      trNodes.push(child);
    } else if (child.tag === 'w:sdt') {
      const content = findChild(child, 'w:sdtContent');
      if (content) trNodes.push(...findChildren(content, 'w:tr'));
    }
  }

  let rowsHtml = '';
  for (let rowIdx = 0; rowIdx < trNodes.length; rowIdx++) {
    const tr = trNodes[rowIdx];
    const trPr = findChild(tr, 'w:trPr');
    const isHeaderRow = rowIdx === 0 || Boolean(findChild(trPr, 'w:tblHeader'));
    const cellTag = isHeaderRow ? 'th' : 'td';

    const tcNodes: XmlNode[] = [];
    for (const child of tr.children) {
      if (child.tag === 'w:tc') {
        tcNodes.push(child);
      } else if (child.tag === 'w:sdt') {
        const content = findChild(child, 'w:sdtContent');
        if (content) tcNodes.push(...findChildren(content, 'w:tc'));
      }
    }

    let cellsHtml = '';
    for (const tc of tcNodes) {
      const tcPr = findChild(tc, 'w:tcPr');
      const gridSpanVal = findChild(tcPr, 'w:gridSpan')?.attrs['w:val'];
      const colspan = gridSpanVal ? parseInt(gridSpanVal, 10) : 1;
      const colspanAttr = colspan > 1 ? ` colspan="${colspan}"` : '';

      const cellParts: string[] = [];
      for (const p of findChildren(tc, 'w:p')) {
        const res = await extractParagraphInlineContent(p, ctx);
        if (res.html) {
          cellParts.push(res.html);
        }
      }
      cellsHtml += `<${cellTag}${colspanAttr}>${cellParts.join('<br>')}</${cellTag}>`;
    }
    rowsHtml += `<tr>${cellsHtml}</tr>`;
  }

  if (!rowsHtml) return '';
  return `<table class="medoc-table" style="width: 100%; border-collapse: collapse; margin: 16px 0;">${rowsHtml}</table>`;
}

async function convertBlockNodesToHtml(nodes: XmlNode[], ctx: ParseContext): Promise<string> {
  const htmlParts: string[] = [];
  let activeListTag: 'ul' | 'ol' | null = null;
  let activeListItems: string[] = [];

  const flushList = (): void => {
    if (activeListTag && activeListItems.length > 0) {
      htmlParts.push(`<${activeListTag}>${activeListItems.join('')}</${activeListTag}>`);
    }
    activeListTag = null;
    activeListItems = [];
  };

  const walkBlocks = async (blockList: XmlNode[]): Promise<void> => {
    for (const node of blockList) {
      if (node.tag === 'w:sdt') {
        const sdtContent = findChild(node, 'w:sdtContent');
        if (sdtContent) {
          await walkBlocks(sdtContent.children);
        }
        continue;
      }

      if (node.tag === 'w:tbl') {
        flushList();
        const tblHtml = await convertTableNodeToHtml(node, ctx);
        if (tblHtml) htmlParts.push(tblHtml);
        continue;
      }

      if (node.tag !== 'w:p') continue;

      const pPr = findChild(node, 'w:pPr');
      if (findChild(pPr, 'w:pageBreakBefore')) {
        flushList();
        htmlParts.push(PAGE_BREAK_HTML);
      }

      const numPr = findChild(pPr, 'w:numPr');
      const numId = findChild(numPr, 'w:numId')?.attrs['w:val'];
      const isListItem = Boolean(numId && numId !== '0');

      const { html: inlineHtml, hasPageBreak } = await extractParagraphInlineContent(node, ctx);

      if (isListItem && numId) {
        const listTag: 'ul' | 'ol' = ctx.numberingMap.get(numId) || 'ul';
        if (activeListTag && activeListTag !== listTag) {
          flushList();
        }
        activeListTag = listTag;
        const alignStyle = getParagraphAlignStyle(pPr);
        activeListItems.push(`<li${alignStyle}>${inlineHtml || '<br>'}</li>`);
        if (hasPageBreak) {
          flushList();
          htmlParts.push(PAGE_BREAK_HTML);
        }
        continue;
      }

      flushList();

      if (hasPageBreak && !inlineHtml.trim()) {
        htmlParts.push(PAGE_BREAK_HTML);
        continue;
      }

      const pStyleVal = (findChild(pPr, 'w:pStyle')?.attrs['w:val'] || '').toLowerCase();
      let headingLevel = 0;
      let isQuote = false;
      if (pStyleVal === 'heading1' || pStyleVal === 'heading 1' || pStyleVal === 'title') {
        headingLevel = 1;
      } else if (pStyleVal === 'heading2' || pStyleVal === 'heading 2') {
        headingLevel = 2;
      } else if (pStyleVal === 'heading3' || pStyleVal === 'heading 3') {
        headingLevel = 3;
      } else if (pStyleVal.includes('quote')) {
        isQuote = true;
      }

      const alignStyle = getParagraphAlignStyle(pPr);

      if (!inlineHtml.trim()) {
        htmlParts.push('<p><br></p>');
      } else if (headingLevel > 0) {
        htmlParts.push(`<h${headingLevel}${alignStyle}>${inlineHtml}</h${headingLevel}>`);
      } else if (isQuote) {
        htmlParts.push(
          `<blockquote style="border-left: 3px solid #cbd5e1; padding-left: 14px; margin: 12px 0; color: #4b5563; font-style: italic;">${inlineHtml}</blockquote>`
        );
      } else {
        htmlParts.push(`<p${alignStyle}>${inlineHtml}</p>`);
      }

      if (hasPageBreak) {
        htmlParts.push(PAGE_BREAK_HTML);
      }
    }
  };

  await walkBlocks(nodes);
  flushList();
  return htmlParts.join('\n');
}

function parseSectPrMetadata(sectPr: XmlNode | undefined): {
  orientation: 'portrait' | 'landscape';
  margin: 'normal' | 'narrow' | 'wide';
  headerRId?: string;
  footerRId?: string;
  firstHeaderRId?: string;
  firstFooterRId?: string;
  differentFirstPage?: boolean;
  start?: number;
} {
  let orientation: 'portrait' | 'landscape' = 'portrait';
  let margin: 'normal' | 'narrow' | 'wide' = 'normal';
  let headerRId: string | undefined;
  let footerRId: string | undefined;

  if (!sectPr) {
    return { orientation, margin };
  }

  const pgSz = findChild(sectPr, 'w:pgSz');
  if (pgSz) {
    const orient = (pgSz.attrs['w:orient'] || '').toLowerCase();
    const w = parseInt(pgSz.attrs['w:w'] || '0', 10);
    const h = parseInt(pgSz.attrs['w:h'] || '0', 10);
    if (orient === 'landscape' || (w > 0 && h > 0 && w > h)) {
      orientation = 'landscape';
    }
  }

  const pgMar = findChild(sectPr, 'w:pgMar');
  if (pgMar) {
    const leftTwips = parseInt(pgMar.attrs['w:left'] || '1440', 10);
    if (!Number.isNaN(leftTwips)) {
      if (leftTwips <= 800) margin = 'narrow';
      else if (leftTwips >= 2000) margin = 'wide';
    }
  }

  const headerRefs = findChildren(sectPr, 'w:headerReference');
  const defaultHeaderRef = headerRefs.find(r => (r.attrs['w:type'] || 'default') === 'default');
  if (defaultHeaderRef) {
    headerRId = defaultHeaderRef.attrs['r:id'];
  }

  const footerRefs = findChildren(sectPr, 'w:footerReference');
  const defaultFooterRef = footerRefs.find(r => (r.attrs['w:type'] || 'default') === 'default');
  if (defaultFooterRef) {
    footerRId = defaultFooterRef.attrs['r:id'];
  }

  const titlePg = findChild(sectPr, 'w:titlePg');
  return {
    orientation, margin, headerRId, footerRId,
    firstHeaderRId: headerRefs.find(r => r.attrs['w:type'] === 'first')?.attrs['r:id'],
    firstFooterRId: footerRefs.find(r => r.attrs['w:type'] === 'first')?.attrs['r:id'],
    differentFirstPage: Boolean(titlePg && !/^(?:0|false|off)$/i.test(titlePg.attrs['w:val'] ?? '1')),
    start: Number(findChild(sectPr, 'w:pgNumType')?.attrs['w:start'] ?? 1),
  };
}

function preservePageFields(parent: XmlNode): void {
  const result: XmlNode[] = [];
  const page = (): XmlNode => ({ tag: 'medocs:page', attrs: {}, children: [], text: '' });
  const isPage = (instruction: string) => /^\s*PAGE(?:\s|$)/i.test(instruction);
  const fieldCharacter = (node: XmlNode) => findChild(node, 'w:fldChar')?.attrs['w:fldCharType'];
  for (let i = 0; i < parent.children.length; i++) {
    const node = parent.children[i];
    if (node.tag === 'w:fldSimple' && isPage(node.attrs['w:instr'] ?? '')) {
      result.push(page());
      continue;
    }
    if (node.tag === 'w:r' && fieldCharacter(node) === 'begin') {
      let depth = 1;
      let instruction = '';
      let separated = false;
      for (let end = i + 1; end < parent.children.length; end++) {
        const part = parent.children[end];
        const character = fieldCharacter(part);
        if (character === 'begin') depth++;
        if (character === 'separate' && depth === 1) separated = true;
        if (character === 'end' && --depth === 0) {
          if (isPage(instruction)) {
            result.push(page());
            i = end;
          }
          break;
        }
        if (!separated && depth === 1) {
          for (const instructionNode of findChildren(part, 'w:instrText')) instruction += getExactText(instructionNode);
        }
      }
      if (parent.children[i] !== node) continue;
    }
    preservePageFields(node);
    result.push(node);
  }
  parent.children = result;
}

async function parseHeaderOrFooterPart(
  zip: JSZip,
  partPath: string,
  relsPath: string,
  numberingMap: Map<string, 'ul' | 'ol'>,
  mediaCache: Map<string, string>
): Promise<string | undefined> {
  const partFile = zip.file(partPath);
  if (!partFile) return undefined;

  const partXml = await partFile.async('text');
  const nodes = parseXml(partXml);
  const root = nodes.find(n => n.tag === 'w:hdr' || n.tag === 'w:ftr');
  if (!root) return undefined;
  preservePageFields(root);

  const relsFile = zip.file(relsPath);
  const rels = parseRelationships(relsFile ? await relsFile.async('text') : undefined);

  const rawHtml = await convertBlockNodesToHtml(root.children, {
    zip,
    rels,
    numberingMap,
    mediaCache,
  });

  const sanitized = sanitizeDocumentHtml(rawHtml).trim();
  if (!sanitized || sanitized === '<p><br></p>') return undefined;
  return sanitized;
}

async function parseCoreTitle(zip: JSZip): Promise<string | undefined> {
  const coreFile = zip.file('docProps/core.xml');
  if (!coreFile) return undefined;

  const coreXml = await coreFile.async('text');
  const nodes = parseXml(coreXml);
  const root = nodes.find(n => n.tag === 'cp:coreProperties' || n.tag.endsWith(':coreProperties'));
  const titleNode = findDescendant(root, 'dc:title');
  if (!titleNode) return undefined;

  const title = getExactText(titleNode).trim();
  return title || undefined;
}

/**
 * Detailed package parser returning sanitized HTML, page layout metadata,
 * document title, and optional header/footer HTML.
 */
export async function parseDocxPackage(data: ArrayBuffer | Uint8Array): Promise<ParsedDocxResult> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Invalid DOCX package: missing word/document.xml');
  }

  const docXml = await docXmlFile.async('text');
  const docNodes = parseXml(docXml);
  const documentNode = docNodes.find(n => n.tag === 'w:document');
  const bodyNode = findChild(documentNode, 'w:body');
  if (!bodyNode) {
    throw new Error('Invalid DOCX package: missing w:body');
  }

  const relsFile = zip.file('word/_rels/document.xml.rels');
  const rels = parseRelationships(relsFile ? await relsFile.async('text') : undefined);

  const numberingFile = zip.file('word/numbering.xml');
  const numberingMap = parseNumberingMap(numberingFile ? await numberingFile.async('text') : undefined);

  const mediaCache = new Map<string, string>();
  const ctx: ParseContext = { zip, rels, numberingMap, mediaCache };

  const sectPr = findChild(bodyNode, 'w:sectPr');
  const { orientation, margin, headerRId, footerRId, firstHeaderRId, firstFooterRId, differentFirstPage, start } = parseSectPrMetadata(sectPr);

  const rawBodyHtml = await convertBlockNodesToHtml(bodyNode.children, ctx);
  const html = sanitizeDocumentHtml(rawBodyHtml);

  function readPart(id?: string, fallback?: string): Promise<string | undefined> {
    const relation = id ? rels.get(id) : undefined;
    const path = relation ? resolveWordTargetPath(relation.target) : fallback;
    if (!path) return Promise.resolve(undefined);
    return parseHeaderOrFooterPart(zip, path, path.replace(/^word\/([^/]+)$/, 'word/_rels/$1.rels'), numberingMap, mediaCache);
  }

  const [headerHtml, footerHtml, firstHeader, firstFooter] = await Promise.all([
    readPart(headerRId, differentFirstPage ? undefined : 'word/header1.xml'),
    readPart(footerRId, differentFirstPage ? undefined : 'word/footer1.xml'),
    readPart(differentFirstPage ? firstHeaderRId : undefined),
    readPart(differentFirstPage ? firstFooterRId : undefined),
  ]);
  const firstPage = differentFirstPage ? { headerHtml: firstHeader ?? '', footerHtml: firstFooter ?? '' } : undefined;
  const hideCover = Boolean(firstPage && !hasPageField(firstHeader) && !hasPageField(firstFooter));
  const displayedStart = (start ?? 1) + (hideCover ? 1 : 0);
  const pageNumbering = hasPageField(headerHtml) || hasPageField(footerHtml)
    ? { hideCover, start: isPageNumberStart(displayedStart) ? displayedStart : 1 }
    : undefined;

  const title = await parseCoreTitle(zip);

  return {
    html,
    margin,
    orientation,
    ...(title ? { title } : {}),
    ...(headerHtml ? { headerHtml } : {}),
    ...(footerHtml ? { footerHtml } : {}),
    ...(firstPage ? { firstPage } : {}),
    ...(pageNumbering ? { pageNumbering } : {}),
  };
}

/**
 * Parses binary .docx data (ArrayBuffer or Uint8Array) into sanitized HTML for WYSIWYG editing.
 */
export async function parseDocxToHtml(data: ArrayBuffer | Uint8Array): Promise<string> {
  const result = await parseDocxPackage(data);
  return result.html;
}
