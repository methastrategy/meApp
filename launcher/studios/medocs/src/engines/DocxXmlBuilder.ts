/**
 * @file DocxXmlBuilder.ts
 * Native OpenXML (.docx) Builder for meDocs Studio
 * Pure-TS HTML AST + Recursive Inline Run Walker + Native Lists, Tables, Images, Headers/Footers & Core Metadata
 */

import { decodeXmlEntities } from './HtmlSanitizer.js';
import { stripWordBreaks } from './ThaiWordBreaker.js';
import { hasPageField, isPageNumberStart, PAGE_FIELD_HTML, wordSectionStart, type FirstPageParts, type PageNumbering } from './PageNumbering.js';

export interface DocxMetadata {
  title?: string;
  creator?: string;
  lastModified?: number;
}

export interface DocxExportOptions extends DocxMetadata {
  margin?: 'normal' | 'narrow' | 'wide';
  orientation?: 'portrait' | 'landscape';
  headerHtml?: string;
  footerHtml?: string;
  firstPage?: FirstPageParts;
  pageNumbering?: PageNumbering | null;
}

interface HtmlNode {
  type: 'text' | 'element';
  tag: string;
  attrs: Record<string, string>;
  text: string;
  children: HtmlNode[];
}

interface InlineStyleState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sub?: boolean;
  sup?: boolean;
  color?: string;
  fontSizePt?: number;
  fontFamily?: string;
  href?: string;
}

interface RelRecord {
  id: string;
  type: string;
  target: string;
  targetMode?: 'External';
}

interface MediaAsset {
  zipPath: string;
  relTarget: string;
  ext: string;
  mime: string;
  base64: string;
}

interface BuildContext {
  printableWidthTwips: number;
  mediaAssets: MediaAsset[];
  mediaExtSet: Set<string>;
  mediaCounter: number;
  hasLists: boolean;
}

interface PartRelTracker {
  rels: RelRecord[];
  nextId: number;
  pageFieldValue?: number;
  addRel(type: string, target: string, targetMode?: 'External'): string;
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img',
  'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const EXT_BY_MIME: Record<string, { ext: string; mime: string }> = {
  png: { ext: 'png', mime: 'image/png' },
  jpeg: { ext: 'jpeg', mime: 'image/jpeg' },
  jpg: { ext: 'jpg', mime: 'image/jpeg' },
  gif: { ext: 'gif', mime: 'image/gif' },
  webp: { ext: 'webp', mime: 'image/webp' },
};

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="TH Sarabun New" w:hAnsi="TH Sarabun New" w:cs="TH Sarabun New"/>
        <w:sz w:val="32"/>
        <w:szCs w:val="32"/>
        <w:lang w:val="th-TH"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:line="320" w:lineRule="auto" w:after="120"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:before="240" w:after="160"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="48"/>
      <w:szCs w:val="48"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:before="180" w:after="120"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="40"/>
      <w:szCs w:val="40"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:before="140" w:after="80"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="36"/>
      <w:szCs w:val="36"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Quote">
    <w:name w:val="Quote"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:ind w:left="720" w:right="720"/>
      <w:spacing w:before="120" w:after="120"/>
    </w:pPr>
    <w:rPr>
      <w:i/>
      <w:color w:val="4B5563"/>
    </w:rPr>
  </w:style>
</w:styles>`;

const NUMBERING_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="1">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="◦"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="2">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerLetter"/>
      <w:lvlText w:val="%2."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1">
    <w:abstractNumId w:val="1"/>
  </w:num>
  <w:num w:numId="2">
    <w:abstractNumId w:val="2"/>
  </w:num>
</w:numbering>`;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeHtmlText(str: string): string {
  return decodeXmlEntities(str.replace(/&nbsp;/gi, '\u00A0'));
}

function createRelTracker(initialRels: RelRecord[] = [], startId = 1): PartRelTracker {
  const rels = [...initialRels];
  let nextId = startId;
  return {
    rels,
    get nextId() {
      return nextId;
    },
    addRel(type: string, target: string, targetMode?: 'External'): string {
      const id = `rId${nextId++}`;
      rels.push({ id, type, target, targetMode });
      return id;
    },
  };
}

function serializeRels(rels: RelRecord[]): string {
  const items = rels
    .map(r => {
      const modeAttr = r.targetMode ? ` TargetMode="${r.targetMode}"` : '';
      return `  <Relationship Id="${escapeXml(r.id)}" Type="${escapeXml(r.type)}" Target="${escapeXml(r.target)}"${modeAttr}/>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n${items}\n</Relationships>`;
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function parseHtmlWithPureTs(html: string): HtmlNode[] {
  const rootChildren: HtmlNode[] = [];
  const stack: HtmlNode[] = [];
  const len = html.length;
  let i = 0;

  const currentChildren = (): HtmlNode[] =>
    stack.length > 0 ? stack[stack.length - 1].children : rootChildren;

  while (i < len) {
    if (html[i] === '<') {
      if (html.startsWith('<!--', i)) {
        const end = html.indexOf('-->', i + 4);
        i = end === -1 ? len : end + 3;
        continue;
      }
      if (html.startsWith('<!', i) || html.startsWith('<?', i)) {
        const end = html.indexOf('>', i + 2);
        i = end === -1 ? len : end + 1;
        continue;
      }

      if (html[i + 1] === '/') {
        const closeEnd = html.indexOf('>', i + 2);
        if (closeEnd === -1) break;
        const closeTag = html.slice(i + 2, closeEnd).trim().toLowerCase();
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s].tag === closeTag) {
            stack.length = s;
            break;
          }
        }
        i = closeEnd + 1;
        continue;
      }

      i += 1;
      while (i < len && isWhitespace(html[i])) i++;
      const tagStart = i;
      while (i < len && !isWhitespace(html[i]) && html[i] !== '>' && html[i] !== '/') i++;
      const tag = html.slice(tagStart, i).toLowerCase();
      if (!tag) {
        i++;
        continue;
      }

      const attrs: Record<string, string> = {};
      let selfClosing = false;

      while (i < len) {
        while (i < len && isWhitespace(html[i])) i++;
        if (i >= len) break;

        if (html[i] === '/' && html[i + 1] === '>') {
          selfClosing = true;
          i += 2;
          break;
        }
        if (html[i] === '>') {
          i += 1;
          break;
        }

        const attrStart = i;
        while (i < len && !isWhitespace(html[i]) && html[i] !== '>' && html[i] !== '/' && html[i] !== '=') i++;
        const attrName = html.slice(attrStart, i).toLowerCase();
        if (!attrName) {
          i++;
          continue;
        }

        while (i < len && isWhitespace(html[i])) i++;
        let attrVal = '';
        if (html[i] === '=') {
          i++;
          while (i < len && isWhitespace(html[i])) i++;
          const quote = html[i];
          if (quote === '"' || quote === "'") {
            i++;
            const valStart = i;
            while (i < len && html[i] !== quote) i++;
            attrVal = decodeHtmlText(html.slice(valStart, i));
            if (html[i] === quote) i++;
          } else {
            const valStart = i;
            while (i < len && !isWhitespace(html[i]) && html[i] !== '>' && html[i] !== '/') i++;
            attrVal = decodeHtmlText(html.slice(valStart, i));
          }
        }
        attrs[attrName] = attrVal;
      }

      // Skip raw content of script/style tags if any slipped in
      if (tag === 'script' || tag === 'style') {
        if (!selfClosing) {
          const closeIdx = html.toLowerCase().indexOf(`</${tag}`, i);
          if (closeIdx === -1) {
            i = len;
          } else {
            const endTag = html.indexOf('>', closeIdx);
            i = endTag === -1 ? len : endTag + 1;
          }
        }
        continue;
      }

      const node: HtmlNode = { type: 'element', tag, attrs, text: '', children: [] };
      currentChildren().push(node);
      if (!selfClosing && !VOID_TAGS.has(tag)) {
        stack.push(node);
      }
    } else {
      const nextTag = html.indexOf('<', i);
      const rawText = nextTag === -1 ? html.slice(i) : html.slice(i, nextTag);
      if (rawText.length > 0) {
        currentChildren().push({
          type: 'text',
          tag: '#text',
          attrs: {},
          text: decodeHtmlText(rawText),
          children: [],
        });
      }
      i = nextTag === -1 ? len : nextTag;
    }
  }

  return rootChildren;
}

function domNodeToHtmlNode(node: Node): HtmlNode | null {
  if (node.nodeType === 3) {
    return {
      type: 'text',
      tag: '#text',
      attrs: {},
      text: node.textContent || '',
      children: [],
    };
  }
  if (node.nodeType !== 1) return null;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'script' || tag === 'style') return null;

  const attrs: Record<string, string> = {};
  if (el.attributes) {
    for (let i = 0; i < el.attributes.length; i++) {
      const attr = el.attributes[i];
      attrs[attr.name.toLowerCase()] = attr.value;
    }
  }

  const children: HtmlNode[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const converted = domNodeToHtmlNode(el.childNodes[i]);
    if (converted) children.push(converted);
  }

  return { type: 'element', tag, attrs, text: '', children };
}

function parseHtmlToAst(html: string): HtmlNode[] {
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      if (doc?.body?.childNodes) {
        const nodes: HtmlNode[] = [];
        for (let i = 0; i < doc.body.childNodes.length; i++) {
          const converted = domNodeToHtmlNode(doc.body.childNodes[i]);
          if (converted) nodes.push(converted);
        }
        return nodes;
      }
    } catch {
      // Fallback to pure-TS tokenizer below
    }
  }
  return parseHtmlWithPureTs(html);
}

function parseStyleDeclarations(styleStr: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!styleStr) return map;
  for (const decl of styleStr.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const key = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (key && val) map[key] = val;
  }
  return map;
}

function rgbOrHexToWordHex(color: string): string {
  const trimmed = color.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (/^[0-9a-fA-F]{3}$/.test(hex)) {
      return hex.split('').map(c => c + c).join('').toUpperCase();
    }
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      return hex.toUpperCase();
    }
  }
  const rgbMatch = /rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    const r = Math.min(255, parseInt(rgbMatch[1], 10)).toString(16).padStart(2, '0');
    const g = Math.min(255, parseInt(rgbMatch[2], 10)).toString(16).padStart(2, '0');
    const b = Math.min(255, parseInt(rgbMatch[3], 10)).toString(16).padStart(2, '0');
    return `${r}${g}${b}`.toUpperCase();
  }
  return '';
}

function parseFontSizePt(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const ptMatch = /^([\d.]+)\s*pt$/i.exec(val.trim());
  if (ptMatch) return parseFloat(ptMatch[1]);
  const pxMatch = /^([\d.]+)\s*px$/i.exec(val.trim());
  if (pxMatch) return parseFloat(pxMatch[1]) * 0.75;
  return undefined;
}

function parseFirstFontFamily(val: string | undefined): string | undefined {
  if (!val) return undefined;
  const first = val.split(',')[0]?.replace(/["']/g, '').trim();
  return first || undefined;
}

function getAstTextContent(node: HtmlNode): string {
  if (node.type === 'text') return stripWordBreaks(node.text);
  return node.children.map(getAstTextContent).join('');
}

function hasClass(node: HtmlNode, className: string): boolean {
  const cls = node.attrs['class'] || '';
  return cls.split(/\s+/).includes(className);
}

function mapHtmlAlignToOpenXml(align: string): string {
  switch (align.toLowerCase()) {
    case 'center':
      return 'center';
    case 'right':
      return 'right';
    case 'justify':
      return 'both';
    case 'thai':
    case 'distributed':
      return 'distribute';
    default:
      return 'left';
  }
}

function getAlignmentXml(node: HtmlNode): string {
  const style = parseStyleDeclarations(node.attrs['style']);
  const align = style['text-align'] || node.attrs['align'] || '';
  if (!align) return '';
  return `<w:jc w:val="${mapHtmlAlignToOpenXml(align)}"/>`;
}

function buildRunPropertiesXml(state: InlineStyleState): string {
  const parts: string[] = [];
  if (state.fontFamily) {
    const clean = escapeXml(state.fontFamily);
    parts.push(`<w:rFonts w:ascii="${clean}" w:hAnsi="${clean}" w:cs="${clean}"/>`);
  }
  if (state.bold) parts.push('<w:b/>');
  if (state.italic) parts.push('<w:i/>');
  if (state.underline) parts.push('<w:u w:val="single"/>');
  if (state.strike) parts.push('<w:strike/>');
  if (state.sub) parts.push('<w:vertAlign w:val="subscript"/>');
  if (state.sup) parts.push('<w:vertAlign w:val="superscript"/>');
  if (state.color) parts.push(`<w:color w:val="${escapeXml(state.color)}"/>`);
  if (state.fontSizePt && state.fontSizePt > 0) {
    const halfPts = Math.round(state.fontSizePt * 2);
    parts.push(`<w:sz w:val="${halfPts}"/><w:szCs w:val="${halfPts}"/>`);
  }
  return parts.length > 0 ? `<w:rPr>${parts.join('')}</w:rPr>` : '';
}

function parseDimensionPx(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const match = /^([\d.]+)\s*(?:px)?$/i.exec(raw.trim());
  if (!match) return undefined;
  const num = parseFloat(match[1]);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function createImageDrawingRun(
  node: HtmlNode,
  ctx: BuildContext,
  relTracker: PartRelTracker
): string {
  const src = (node.attrs['src'] || '').trim();
  const dataMatch = /^data:image\/(png|jpeg|jpg|gif|webp);base64,([\s\S]+)$/i.exec(src);
  if (!dataMatch) return '';

  const rawSubtype = dataMatch[1].toLowerCase();
  const cleanBase64 = dataMatch[2].replace(/\s+/g, '');
  if (!cleanBase64) return '';

  const extMeta = EXT_BY_MIME[rawSubtype];
  if (!extMeta) return '';

  const imgIndex = ++ctx.mediaCounter;
  const fileName = `image${imgIndex}.${extMeta.ext}`;
  const relTarget = `media/${fileName}`;
  const zipPath = `word/${relTarget}`;

  ctx.mediaAssets.push({
    zipPath,
    relTarget,
    ext: extMeta.ext,
    mime: extMeta.mime,
    base64: cleanBase64,
  });
  ctx.mediaExtSet.add(extMeta.ext);

  const rId = relTracker.addRel(
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
    relTarget
  );

  const style = parseStyleDeclarations(node.attrs['style']);
  const widthPx = parseDimensionPx(node.attrs['width']) || parseDimensionPx(style['width']) || 320;
  const heightPx = parseDimensionPx(node.attrs['height']) || parseDimensionPx(style['height']) || Math.round(widthPx * 0.75);

  const maxWidthEmu = ctx.printableWidthTwips * 635;
  const cx = Math.min(Math.round(widthPx * 9525), maxWidthEmu);
  const cy = Math.round(heightPx * 9525);
  const alt = stripWordBreaks(node.attrs['alt'] || `Image ${imgIndex}`);

  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${imgIndex}" name="Picture ${imgIndex}" descr="${escapeXml(alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${imgIndex}" name="${escapeXml(fileName)}" descr="${escapeXml(alt)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${escapeXml(rId)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function mergeInlineState(base: InlineStyleState, node: HtmlNode): InlineStyleState {
  const next: InlineStyleState = { ...base };
  const tag = node.tag;

  if (tag === 'b' || tag === 'strong') next.bold = true;
  if (tag === 'i' || tag === 'em') next.italic = true;
  if (tag === 'u') next.underline = true;
  if (tag === 's' || tag === 'del' || tag === 'strike') next.strike = true;
  if (tag === 'sub') {
    next.sub = true;
    next.sup = false;
  }
  if (tag === 'sup') {
    next.sup = true;
    next.sub = false;
  }
  if (tag === 'code') next.fontFamily = 'Consolas';
  if (tag === 'a' && node.attrs['href']) {
    const href = node.attrs['href'].trim();
    if (!/^(?:javascript|vbscript):/i.test(href)) {
      next.href = href;
      if (!next.color) next.color = '2563EB';
      next.underline = true;
    }
  }

  const style = parseStyleDeclarations(node.attrs['style']);
  if (style['font-weight'] === 'bold' || parseInt(style['font-weight'] || '0', 10) >= 600) {
    next.bold = true;
  }
  if (style['font-style'] === 'italic') next.italic = true;
  if (style['text-decoration']?.includes('underline')) next.underline = true;
  if (style['text-decoration']?.includes('line-through')) next.strike = true;
  if (style['color']) {
    const hex = rgbOrHexToWordHex(style['color']);
    if (hex) next.color = hex;
  }
  const szPt = parseFontSizePt(style['font-size']);
  if (szPt) next.fontSizePt = szPt;
  const fontFam = parseFirstFontFamily(style['font-family']);
  if (fontFam) next.fontFamily = fontFam;

  return next;
}

function isAllowedHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('#') ||
    (!trimmed.includes(':') && trimmed.length > 0)
  );
}

/**
 * Recursive inline run walker accumulating nested formatting across arbitrary inline tags.
 */
function walkInlineRuns(
  nodes: HtmlNode[],
  state: InlineStyleState,
  ctx: BuildContext,
  relTracker: PartRelTracker,
  runs: string[]
): void {
  for (const node of nodes) {
    if (node.type === 'text') {
      const cleanText = stripWordBreaks(node.text);
      if (!cleanText) continue;

      const rPrXml = buildRunPropertiesXml(state);
      const runXml = `<w:r>${rPrXml}<w:t xml:space="preserve">${escapeXml(cleanText)}</w:t></w:r>`;

      if (state.href && isAllowedHref(state.href)) {
        const rId = relTracker.addRel(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
          state.href,
          'External'
        );
        runs.push(`<w:hyperlink r:id="${escapeXml(rId)}">${runXml}</w:hyperlink>`);
      } else {
        runs.push(runXml);
      }
      continue;
    }

    if (node.tag === 'br') {
      runs.push('<w:r><w:br/></w:r>');
      continue;
    }

    if (node.tag === 'img') {
      const imgRun = createImageDrawingRun(node, ctx, relTracker);
      if (imgRun) runs.push(imgRun);
      continue;
    }

    const nextState = mergeInlineState(state, node);
    if (node.attrs['data-page-number'] === 'true') {
      if (relTracker.pageFieldValue !== undefined) {
        runs.push(`<w:fldSimple w:instr=" PAGE " w:dirty="true"><w:r>${buildRunPropertiesXml(nextState)}<w:t>${relTracker.pageFieldValue}</w:t></w:r></w:fldSimple>`);
      }
      continue;
    }
    walkInlineRuns(node.children, nextState, ctx, relTracker, runs);
  }
}

function collectRunsForElement(
  el: HtmlNode,
  initialState: InlineStyleState,
  ctx: BuildContext,
  relTracker: PartRelTracker
): string {
  const runs: string[] = [];
  walkInlineRuns(el.children, initialState, ctx, relTracker, runs);
  return runs.join('');
}

function collectTableRows(tableNode: HtmlNode): HtmlNode[] {
  const rows: HtmlNode[] = [];
  for (const child of tableNode.children) {
    if (child.type !== 'element') continue;
    if (child.tag === 'tr') {
      rows.push(child);
    } else if (child.tag === 'thead' || child.tag === 'tbody' || child.tag === 'tfoot') {
      for (const sub of child.children) {
        if (sub.type === 'element' && sub.tag === 'tr') rows.push(sub);
      }
    }
  }
  return rows;
}

function convertTableToOpenXml(
  tableNode: HtmlNode,
  ctx: BuildContext,
  relTracker: PartRelTracker
): string {
  const trNodes = collectTableRows(tableNode);
  if (trNodes.length === 0) return '';

  let maxCols = 1;
  const rowCellsList: HtmlNode[][] = trNodes.map(tr => {
    const cells = tr.children.filter(c => c.type === 'element' && (c.tag === 'th' || c.tag === 'td'));
    if (cells.length > maxCols) maxCols = cells.length;
    return cells;
  });

  const totalWidth = ctx.printableWidthTwips;
  const colWidth = Math.max(720, Math.floor(totalWidth / maxCols));
  const gridColsXml = Array.from({ length: maxCols }, () => `<w:gridCol w:w="${colWidth}"/>`).join('');

  const trXmlParts: string[] = [];
  for (let rIdx = 0; rIdx < rowCellsList.length; rIdx++) {
    const cells = rowCellsList[rIdx];
    const tcXmlParts: string[] = [];
    for (const tc of cells) {
      const isHeader = tc.tag === 'th';
      const colspan = parseInt(tc.attrs['colspan'] || '1', 10);
      const cellWidth = colspan > 1 ? colWidth * colspan : colWidth;
      const gridSpanXml = colspan > 1 ? `<w:gridSpan w:val="${colspan}"/>` : '';
      const shdXml = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F4F8"/>' : '';

      const hasBlockChildren = tc.children.some(
        c => c.type === 'element' && (c.tag === 'p' || c.tag === 'ul' || c.tag === 'ol' || c.tag === 'div')
      );

      let cellBodyXml = '';
      if (hasBlockChildren) {
        cellBodyXml = convertNodesToOpenXml(tc.children, ctx, relTracker);
      } else {
        const runs = collectRunsForElement(tc, isHeader ? { bold: true } : {}, ctx, relTracker);
        const jcXml = isHeader ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : '';
        cellBodyXml = `<w:p>${jcXml}${runs || '<w:r><w:t></w:t></w:r>'}</w:p>`;
      }

      tcXmlParts.push(
        `<w:tc><w:tcPr><w:tcW w:w="${cellWidth}" w:type="dxa"/>${gridSpanXml}${shdXml}</w:tcPr>${cellBodyXml}</w:tc>`
      );
    }
    trXmlParts.push(`<w:tr>${tcXmlParts.join('')}</w:tr>`);
  }

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalWidth}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E0E0E0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E0E0E0"/></w:tblBorders></w:tblPr><w:tblGrid>${gridColsXml}</w:tblGrid>${trXmlParts.join('')}</w:tbl>`;
}

function convertListToOpenXml(
  listNode: HtmlNode,
  isOrdered: boolean,
  level: number,
  ctx: BuildContext,
  relTracker: PartRelTracker
): string {
  ctx.hasLists = true;
  const numId = isOrdered ? '2' : '1';
  const ilvl = Math.min(level, 1);
  const xmlParts: string[] = [];

  for (const child of listNode.children) {
    if (child.type !== 'element' || child.tag !== 'li') continue;

    const inlineNodes: HtmlNode[] = [];
    const nestedLists: HtmlNode[] = [];
    for (const liChild of child.children) {
      if (liChild.type === 'element' && (liChild.tag === 'ul' || liChild.tag === 'ol')) {
        nestedLists.push(liChild);
      } else {
        inlineNodes.push(liChild);
      }
    }

    const runs: string[] = [];
    walkInlineRuns(inlineNodes, {}, ctx, relTracker, runs);
    const jcXml = getAlignmentXml(child);
    xmlParts.push(
      `<w:p><w:pPr><w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>${jcXml}</w:pPr>${runs.join('')}</w:p>`
    );

    for (const nested of nestedLists) {
      xmlParts.push(convertListToOpenXml(nested, nested.tag === 'ol', level + 1, ctx, relTracker));
    }
  }

  return xmlParts.join('\n');
}

function convertNodesToOpenXml(
  nodes: HtmlNode[],
  ctx: BuildContext,
  relTracker: PartRelTracker
): string {
  const xmlParts: string[] = [];

  for (const node of nodes) {
    if (node.type === 'text') {
      const text = stripWordBreaks(node.text).trim();
      if (text) {
        xmlParts.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`);
      }
      continue;
    }

    const tag = node.tag;
    const style = parseStyleDeclarations(node.attrs['style']);

    if (
      hasClass(node, 'medoc-page-break') ||
      node.attrs['data-page-break'] === 'true' ||
      style['page-break-after'] === 'always'
    ) {
      xmlParts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      continue;
    }

    if (tag === 'div' && hasClass(node, 'medoc-paper-page')) {
      xmlParts.push(convertNodesToOpenXml(node.children, ctx, relTracker));
      continue;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
      const jcXml = getAlignmentXml(node);
      const runs = collectRunsForElement(node, {}, ctx, relTracker);
      xmlParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading${level}"/>${jcXml}</w:pPr>${runs}</w:p>`
      );
    } else if (tag === 'blockquote') {
      const runs = collectRunsForElement(node, {}, ctx, relTracker);
      xmlParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Quote"/><w:ind w:left="720" w:right="720"/></w:pPr>${runs}</w:p>`
      );
    } else if (tag === 'pre') {
      const text = getAstTextContent(node);
      xmlParts.push(
        `<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
      );
    } else if (tag === 'hr') {
      xmlParts.push(
        '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CBD5E1"/></w:pBdr></w:pPr></w:p>'
      );
    } else if (tag === 'div' && hasClass(node, 'medoc-math-display')) {
      const mathText = stripWordBreaks(getAstTextContent(node) || node.attrs['data-latex'] || '');
      xmlParts.push(
        `<w:p><w:pPr><w:jc w:val="center"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">${escapeXml(mathText)}</w:t></w:r></w:p>`
      );
    } else if (tag === 'table') {
      const tblXml = convertTableToOpenXml(node, ctx, relTracker);
      if (tblXml) xmlParts.push(tblXml);
    } else if (tag === 'ul' || tag === 'ol') {
      xmlParts.push(convertListToOpenXml(node, tag === 'ol', 0, ctx, relTracker));
    } else if (tag === 'img') {
      const imgRun = createImageDrawingRun(node, ctx, relTracker);
      if (imgRun) {
        const jcXml = getAlignmentXml(node);
        xmlParts.push(`<w:p>${jcXml ? `<w:pPr>${jcXml}</w:pPr>` : ''}${imgRun}</w:p>`);
      }
    } else {
      const jcXml = getAlignmentXml(node);
      const runs = collectRunsForElement(node, {}, ctx, relTracker);
      xmlParts.push(
        `<w:p>${jcXml ? `<w:pPr>${jcXml}</w:pPr>` : ''}${runs}</w:p>`
      );
    }
  }

  return xmlParts.join('\n');
}

function buildCorePropsXml(options: DocxExportOptions): string {
  const title = stripWordBreaks(options.title || 'Untitled Document');
  const creator = stripWordBreaks(options.creator || 'meDocs Studio');
  const modifiedIso = new Date(options.lastModified ?? Date.now()).toISOString();

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>${escapeXml(creator)}</dc:creator>
  <cp:lastModifiedBy>${escapeXml(creator)}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${modifiedIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${modifiedIso}</dcterms:modified>
</cp:coreProperties>`;
}

function buildContentTypesXml(
  ctx: BuildContext,
  headerFooterParts: { name: string; kind: 'header' | 'footer' }[],
): string {
  const defaults = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
  ];
  for (const ext of ctx.mediaExtSet) {
    const meta = EXT_BY_MIME[ext];
    if (meta) {
      defaults.push(`<Default Extension="${ext}" ContentType="${meta.mime}"/>`);
    }
  }

  const overrides = [
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
  ];
  if (ctx.hasLists) {
    overrides.push(
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
    );
  }
  for (const { name, kind } of headerFooterParts) {
    overrides.push(`<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n  ${defaults.join('\n  ')}\n  ${overrides.join('\n  ')}\n</Types>`;
}

/**
 * Converts rich HTML content (from WYSIWYG paper editor) into standard OpenXML (.docx) bytes.
 */
export async function exportHtmlToDocx(
  htmlContent: string,
  options: DocxExportOptions = {}
): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const word = zip.folder('word')!;

  const isLandscape = options.orientation === 'landscape';
  const pgW = isLandscape ? 16838 : 11906;
  const pgH = isLandscape ? 11906 : 16838;
  const orientAttr = isLandscape ? ' w:orient="landscape"' : ' w:orient="portrait"';

  let marginTwips = 1440;
  if (options.margin === 'narrow') marginTwips = 720;
  else if (options.margin === 'wide') marginTwips = 2160;

  const ctx: BuildContext = {
    printableWidthTwips: pgW - 2 * marginTwips,
    mediaAssets: [],
    mediaExtSet: new Set<string>(),
    mediaCounter: 0,
    hasLists: false,
  };

  const docRels = createRelTracker([
    {
      id: 'rId1',
      type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
      target: 'styles.xml',
    },
  ], 2);

  const bodyAst = parseHtmlToAst(htmlContent);
  const bodyXml = convertNodesToOpenXml(bodyAst, ctx, docRels) || '<w:p><w:r><w:t></w:t></w:r></w:p>';

  const numbering = options.pageNumbering && isPageNumberStart(options.pageNumbering.start)
    ? options.pageNumbering
    : undefined;
  const hasFirstPage = Boolean(numbering?.hideCover || options.firstPage);
  const overrides: { name: string; kind: 'header' | 'footer' }[] = [];

  function writeHeaderFooter(
    kind: 'header' | 'footer',
    type: 'default' | 'first',
    html: string,
    pageFieldValue?: number,
  ): string {
    if (!html.trim()) return '';
    const tracker = createRelTracker();
    tracker.pageFieldValue = pageFieldValue;
    const body = convertNodesToOpenXml(parseHtmlToAst(html), ctx, tracker) || '<w:p/>';
    const name = `${kind}${type === 'default' ? 1 : 2}.xml`;
    const root = kind === 'header' ? 'hdr' : 'ftr';
    word.file(name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:${root} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">${body}</w:${root}>`);
    if (tracker.rels.length) word.file(`_rels/${name}.rels`, serializeRels(tracker.rels));
    overrides.push({ name, kind });
    const id = docRels.addRel(`http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}`, name);
    return `<w:${kind}Reference w:type="${type}" r:id="${id}"/>`;
  }

  function refs(type: 'default' | 'first', header = '', footer = '', number?: number): string {
    const autoFooter = number !== undefined && !hasPageField(header) && !hasPageField(footer)
      ? `<p style="text-align: center;">${PAGE_FIELD_HTML}</p>`
      : '';
    return writeHeaderFooter('header', type, header, number)
      + writeHeaderFooter('footer', type, footer + autoFooter, number);
  }

  const partRefs = refs('default', options.headerHtml, options.footerHtml, numbering?.start)
    + (hasFirstPage
      ? refs(
        'first',
        options.firstPage?.headerHtml ?? options.headerHtml,
        options.firstPage?.footerHtml ?? options.footerHtml,
        numbering?.hideCover ? undefined : numbering?.start,
      )
      : '');

  if (ctx.hasLists) {
    docRels.addRel(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering',
      'numbering.xml'
    );
    word.file('numbering.xml', NUMBERING_XML);
  }

  for (const media of ctx.mediaAssets) {
    zip.file(media.zipPath, media.base64, { base64: true });
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      ${partRefs}
      <w:pgSz w:w="${pgW}" w:h="${pgH}"${orientAttr}/>
      <w:pgMar w:top="${marginTwips}" w:right="${marginTwips}" w:bottom="${marginTwips}" w:left="${marginTwips}"
               w:header="720" w:footer="720" w:gutter="0"/>
      ${numbering ? `<w:pgNumType w:start="${wordSectionStart(numbering)}"/>` : ''}
      <w:cols w:space="720"/>
      ${hasFirstPage ? '<w:titlePg/>' : ''}
      <w:docGrid w:linePitch="360"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const rootRels = createRelTracker([
    {
      id: 'rId1',
      type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
      target: 'word/document.xml',
    },
    {
      id: 'rId2',
      type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
      target: 'docProps/core.xml',
    },
  ]);

  zip.file('[Content_Types].xml', buildContentTypesXml(ctx, overrides));
  zip.file('_rels/.rels', serializeRels(rootRels.rels));
  zip.file('docProps/core.xml', buildCorePropsXml(options));
  word.file('_rels/document.xml.rels', serializeRels(docRels.rels));
  word.file('styles.xml', STYLES_XML);
  word.file('document.xml', documentXml);

  return await zip.generateAsync({
    type: 'uint8array',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
