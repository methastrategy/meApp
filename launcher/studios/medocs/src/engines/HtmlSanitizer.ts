/**
 * @file HtmlSanitizer.ts
 * meDocs Studio — Pure-TypeScript HTML Sanitizer, Entity Codec & Numeral HTML Transformer
 * Zero external dependencies — deterministic across Browser and Node without DOMParser
 */

import { toggleThaiNumerals, toThaiNumerals, toArabicNumerals } from '@mecraft/core-bridge';

const ALLOWED_TAGS = new Set<string>([
  'p', 'br',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'sub', 'sup',
  'span', 'div', 'blockquote', 'pre', 'code',
  'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'hr', 'img', 'a',
]);

const VOID_TAGS = new Set<string>(['br', 'hr', 'img']);

const DROP_CONTENT_TAGS = new Set<string>([
  'script', 'style', 'iframe', 'object', 'embed',
  'svg', 'form', 'math', 'noscript', 'template', 'textarea', 'applet',
]);

const RAWTEXT_DROP_TAGS = new Set<string>(['script', 'style', 'textarea']);
const VOID_DROP_TAGS = new Set<string>(['embed']);

const ALLOWED_ATTRS = new Set<string>([
  'class', 'style', 'align',
  'href', 'target', 'rel',
  'src', 'alt', 'width', 'height',
  'colspan', 'rowspan',
  'data-page-break', 'data-page-number', 'data-latex', 'data-math',
  'contenteditable',
]);

const ALLOWED_STYLE_PROPS = new Set<string>([
  'text-align', 'text-justify', 'color', 'background', 'background-color',
  'font-size', 'font-family', 'line-height',
  'border', 'border-top', 'border-left', 'border-right', 'border-bottom',
  'border-collapse', 'border-radius',
  'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom',
  'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
  'width', 'max-width', 'height',
  'page-break-after', 'font-style', 'font-weight', 'text-decoration',
  'display', 'text-indent', 'white-space', 'overflow-x',
]);

const SAFE_IMG_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const DANGEROUS_CSS_VALUE_RE = /expression\s*\(|url\s*\(|javascript:|vbscript:|-moz-binding|behavior\s*:|@import/i;

/**
 * Decodes standard XML/HTML character entities in a single pass.
 * Handles named (&amp;, &lt;, &gt;, &quot;, &apos;), decimal (&#123;), and hex (&#x1A;) entities.
 */
export function decodeXmlEntities(str: string): string {
  if (!str) return '';
  return str.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d+)|#x([0-9a-fA-F]+));/g, (_full, named, dec, hex) => {
    if (named) {
      switch (named) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
      }
    }
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      return '';
    }
    try {
      return String.fromCodePoint(code);
    } catch {
      return '';
    }
  });
}

/**
 * Escapes special characters for safe HTML attribute serialization.
 */
export function escapeHtmlAttr(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Decodes entities (including obfuscated semicolon-less entities and control entities)
 * for security inspection of URLs and CSS values.
 */
function decodeForSecurityCheck(str: string): string {
  return decodeXmlEntities(str)
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
    .replace(/&apos;/gi, "'")
    .replace(/&quot;/gi, '"');
}

function isSafeHref(rawValue: string): boolean {
  const decoded = decodeForSecurityCheck(rawValue);
  const normalized = decoded.replace(/[\s\x00-\x1f\x7f-\x9f]/g, '').toLowerCase();
  if (!normalized) return false;

  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:')
  ) {
    return false;
  }

  if (
    normalized.startsWith('https:') ||
    normalized.startsWith('http:') ||
    normalized.startsWith('mailto:') ||
    normalized.startsWith('#') ||
    normalized.startsWith('/') ||
    normalized.startsWith('./') ||
    normalized.startsWith('../')
  ) {
    return true;
  }

  // Relative path without explicit scheme (reject any unknown scheme like custom:)
  return !/^[a-z][a-z0-9+.-]*:/i.test(normalized);
}

function isSafeImgSrc(rawValue: string): boolean {
  const decoded = decodeForSecurityCheck(rawValue);
  const normalized = decoded.replace(/[\s\x00-\x1f\x7f-\x9f]/g, '');
  if (!normalized) return false;

  const lower = normalized.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return true;
  }
  return SAFE_IMG_DATA_URI_RE.test(normalized);
}

function sanitizeStyleValue(rawStyle: string): string {
  const decoded = decodeXmlEntities(rawStyle);
  const declarations: string[] = [];

  // Split declarations on ';' outside single/double quotes
  let current = '';
  let quoteChar: string | null = null;
  for (let i = 0; i < decoded.length; i++) {
    const ch = decoded[i];
    if (quoteChar) {
      current += ch;
      if (ch === quoteChar && decoded[i - 1] !== '\\') {
        quoteChar = null;
      }
    } else if (ch === '"' || ch === "'") {
      quoteChar = ch;
      current += ch;
    } else if (ch === ';') {
      declarations.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) {
    declarations.push(current);
  }

  const safeParts: string[] = [];
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val || !ALLOWED_STYLE_PROPS.has(prop)) continue;

    const valForCheck = decodeForSecurityCheck(val).replace(/[\x00-\x1f\x7f-\x9f]/g, '');
    if (DANGEROUS_CSS_VALUE_RE.test(valForCheck)) continue;

    safeParts.push(`${prop}: ${val}`);
  }

  return safeParts.join('; ');
}

interface ParsedAttribute {
  name: string;
  value: string | null;
}

function parseTagAttributes(src: string, startPos: number): {
  attrs: ParsedAttribute[];
  selfClosing: boolean;
  endPos: number;
} {
  const len = src.length;
  let pos = startPos;
  const attrs: ParsedAttribute[] = [];
  let selfClosing = false;

  while (pos < len) {
    // Skip whitespace
    while (pos < len && /[\s\u0000]/.test(src[pos])) pos++;
    if (pos >= len) break;

    if (src[pos] === '>') {
      pos++;
      break;
    }

    if (src[pos] === '/') {
      pos++;
      while (pos < len && /\s/.test(src[pos])) pos++;
      if (pos < len && src[pos] === '>') {
        selfClosing = true;
        pos++;
        break;
      }
      continue;
    }

    // Parse attribute name
    const nameStart = pos;
    while (pos < len && !/[\s=/>]/.test(src[pos])) pos++;
    const rawName = src.slice(nameStart, pos);
    if (!rawName) {
      pos++;
      continue;
    }

    // Skip whitespace after name
    while (pos < len && /\s/.test(src[pos])) pos++;

    let value: string | null = null;
    if (pos < len && src[pos] === '=') {
      pos++;
      while (pos < len && /\s/.test(src[pos])) pos++;
      if (pos < len && (src[pos] === '"' || src[pos] === "'")) {
        const quote = src[pos++];
        const valStart = pos;
        while (pos < len && src[pos] !== quote) pos++;
        value = src.slice(valStart, pos);
        if (pos < len && src[pos] === quote) pos++;
      } else {
        const valStart = pos;
        while (pos < len && !/[\s>]/.test(src[pos])) {
          // Handle unquoted value followed by />
          if (src[pos] === '/' && pos + 1 < len && src[pos + 1] === '>') break;
          pos++;
        }
        value = src.slice(valStart, pos);
      }
    }

    attrs.push({ name: rawName, value });
  }

  return { attrs, selfClosing, endPos: pos };
}

function skipDroppedElementContent(src: string, startPos: number, tagName: string): number {
  const lowerSrc = src.toLowerCase();
  const len = src.length;
  let pos = startPos;

  if (RAWTEXT_DROP_TAGS.has(tagName)) {
    const closePattern = new RegExp(`</${tagName}\\b[^>]*>`, 'i');
    const rest = src.slice(pos);
    const match = closePattern.exec(rest);
    return match ? pos + match.index + match[0].length : len;
  }

  let depth = 1;
  const openPrefix = `<${tagName}`;
  const closePrefix = `</${tagName}`;

  while (pos < len && depth > 0) {
    const nextLt = lowerSrc.indexOf('<', pos);
    if (nextLt === -1) return len;

    if (lowerSrc.startsWith(closePrefix, nextLt)) {
      const after = nextLt + closePrefix.length;
      if (after >= len || /[\s/>]/.test(lowerSrc[after])) {
        const closeEnd = src.indexOf('>', after);
        if (closeEnd === -1) return len;
        depth--;
        pos = closeEnd + 1;
        continue;
      }
    }

    if (lowerSrc.startsWith(openPrefix, nextLt)) {
      const after = nextLt + openPrefix.length;
      if (after >= len || /[\s/>]/.test(lowerSrc[after])) {
        const parsed = parseTagAttributes(src, after);
        if (!parsed.selfClosing) {
          depth++;
        }
        pos = parsed.endPos;
        continue;
      }
    }

    pos = nextLt + 1;
  }

  return pos;
}

function sanitizeAttributes(tagName: string, attrs: ParsedAttribute[]): string {
  const emitted: string[] = [];
  const seen = new Set<string>();

  for (const attr of attrs) {
    const attrName = attr.name.toLowerCase();
    if (!attrName || attrName.startsWith('on') || !ALLOWED_ATTRS.has(attrName)) {
      continue;
    }
    if (seen.has(attrName)) continue;
    seen.add(attrName);

    const rawVal = attr.value;

    if (attrName === 'href') {
      if (tagName !== 'a' || rawVal === null || !isSafeHref(rawVal)) continue;
      const cleanHref = escapeHtmlAttr(decodeXmlEntities(rawVal).trim());
      emitted.push(`href="${cleanHref}"`);
      continue;
    }

    if (attrName === 'src') {
      if (tagName !== 'img' || rawVal === null || !isSafeImgSrc(rawVal)) continue;
      const cleanSrc = escapeHtmlAttr(decodeXmlEntities(rawVal).trim());
      emitted.push(`src="${cleanSrc}"`);
      continue;
    }

    if (attrName === 'style') {
      if (rawVal === null) continue;
      const cleanStyle = sanitizeStyleValue(rawVal);
      if (cleanStyle) {
        emitted.push(`style="${escapeHtmlAttr(cleanStyle)}"`);
      }
      continue;
    }

    if (attrName === 'colspan' || attrName === 'rowspan') {
      if (rawVal === null || !/^\d+$/.test(rawVal.trim())) continue;
      emitted.push(`${attrName}="${rawVal.trim()}"`);
      continue;
    }

    if (attrName === 'target') {
      if (rawVal === null) continue;
      const t = rawVal.trim().toLowerCase();
      if (t === '_blank' || t === '_self' || t === '_parent' || t === '_top') {
        emitted.push(`target="${t}"`);
      }
      continue;
    }

    if (attrName === 'contenteditable') {
      if (rawVal === null || rawVal.trim() === '') {
        emitted.push('contenteditable="true"');
      } else {
        const ce = rawVal.trim().toLowerCase();
        if (ce === 'true' || ce === 'false') {
          emitted.push(`contenteditable="${ce}"`);
        }
      }
      continue;
    }

    if (rawVal === null) {
      emitted.push(attrName);
    } else {
      emitted.push(`${attrName}="${escapeHtmlAttr(decodeXmlEntities(rawVal))}"`);
    }
  }

  return emitted.length > 0 ? ` ${emitted.join(' ')}` : '';
}

/**
 * Pure-TS allowlist HTML sanitizer for document content.
 * Works identically in Browser and Node without DOMParser.
 */
export function sanitizeDocumentHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  const len = html.length;
  const out: string[] = [];
  let pos = 0;

  while (pos < len) {
    const ltIdx = html.indexOf('<', pos);
    if (ltIdx === -1) {
      out.push(html.slice(pos));
      break;
    }

    if (ltIdx > pos) {
      out.push(html.slice(pos, ltIdx));
    }

    // HTML comment <!-- ... -->
    if (html.startsWith('<!--', ltIdx)) {
      const commentEnd = html.indexOf('-->', ltIdx + 4);
      pos = commentEnd === -1 ? len : commentEnd + 3;
      continue;
    }

    // DOCTYPE / XML processing instruction <!...> or <?...>
    if (html[ltIdx + 1] === '!' || html[ltIdx + 1] === '?') {
      const gtIdx = html.indexOf('>', ltIdx + 2);
      pos = gtIdx === -1 ? len : gtIdx + 1;
      continue;
    }

    // Closing tag </tag>
    if (html[ltIdx + 1] === '/') {
      const closeMatch = /^<\/([a-zA-Z][a-zA-Z0-9:-]*)\s*>/.exec(html.slice(ltIdx));
      if (closeMatch) {
        const tagName = closeMatch[1].toLowerCase();
        pos = ltIdx + closeMatch[0].length;
        if (ALLOWED_TAGS.has(tagName) && !VOID_TAGS.has(tagName)) {
          out.push(`</${tagName}>`);
        }
        continue;
      }
      // Malformed closing tag: skip until '>' or escape
      const gtIdx = html.indexOf('>', ltIdx + 2);
      if (gtIdx !== -1 && /^<\/[a-zA-Z]/.test(html.slice(ltIdx))) {
        pos = gtIdx + 1;
      } else {
        out.push('&lt;');
        pos = ltIdx + 1;
      }
      continue;
    }

    // Opening tag <tag ...>
    const openMatch = /^<([a-zA-Z][a-zA-Z0-9:-]*)(?=[\s/>]|$)/.exec(html.slice(ltIdx));
    if (!openMatch) {
      out.push('&lt;');
      pos = ltIdx + 1;
      continue;
    }

    const tagName = openMatch[1].toLowerCase();
    const attrStart = ltIdx + openMatch[0].length;
    const { attrs, selfClosing, endPos } = parseTagAttributes(html, attrStart);
    pos = endPos;

    if (DROP_CONTENT_TAGS.has(tagName)) {
      if (!selfClosing && !VOID_DROP_TAGS.has(tagName)) {
        pos = skipDroppedElementContent(html, pos, tagName);
      }
      continue;
    }

    if (ALLOWED_TAGS.has(tagName)) {
      const attrStr = sanitizeAttributes(tagName, attrs);
      out.push(`<${tagName}${attrStr}>`);
    }
    // Non-allowlisted non-dangerous tags (e.g. <font>, <center>) are unwrapped cleanly
  }

  return out.join('');
}

/**
 * Toggles Thai/Arabic numerals only in plain text segments of HTML,
 * never altering HTML tags, CSS inline styles, attributes, or character entities.
 */
export function toggleThaiNumeralsInHtml(html: string): string {
  if (!html) return '';

  const parts = html.split(/(<[^>]+>|&[a-zA-Z0-9#]+;)/g);
  const isTagOrEntity = (part: string): boolean =>
    (part.startsWith('<') && part.endsWith('>')) ||
    (part.startsWith('&') && part.endsWith(';'));

  const plainSegments = parts.filter(part => part.length > 0 && !isTagOrEntity(part));
  const combinedPlain = plainSegments.join(' ');
  if (!/[0-9๐-๙]/.test(combinedPlain)) {
    return html;
  }

  // Use toggleThaiNumerals on the combined plain text to determine the document-wide direction
  const toggledSample = toggleThaiNumerals(combinedPlain);
  const targetIsArabic = /[0-9]/.test(toggledSample) && !/[๐-๙]/.test(toggledSample);

  return parts
    .map(part => {
      if (!part || isTagOrEntity(part)) return part;
      return targetIsArabic ? toArabicNumerals(part) : toThaiNumerals(part);
    })
    .join('');
}
