/**
 * @file MarkdownEngine.ts
 * meDocs Studio — Markdown, KaTeX Math & Mermaid Processing Engine
 * 100% In-Device Client-Side Execution
 */

import { marked, Marked } from 'marked';
import katex from 'katex';
import { countWordsThaiMixed } from '@mecraft/core-bridge';
import { parseFrontMatter } from './FrontMatter.js';
import { sanitizeDocumentHtml, decodeXmlEntities, escapeHtmlAttr } from './HtmlSanitizer.js';

export interface DocumentStats {
  words: number;
  characters: number;
  lines: number;
  readingTimeMinutes: number;
}

export interface RenderOptions {
  enableKaTeX?: boolean;
  enableMermaid?: boolean;
  enableSyntaxHighlight?: boolean;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n');
}

/**
 * Strips dangerous HTML tags, inline event listeners, and dangerous URI protocols (XSS Defense)
 */
export function sanitizeRenderedHtml(html: string): string {
  if (!html) return '';
  let clean = html;

  // 1. Multi-pass removal of dangerous executable/embedding tags (and their contents)
  // Loop ensures nested tricks like <scr<script></script>ipt> are completely eliminated
  let prevTags = '';
  while (prevTags !== clean) {
    prevTags = clean;
    clean = clean.replace(/<script\b[^>]*>[\s\S]*?(?:<\/script>|$)/gi, '');
    clean = clean.replace(/<script\b[\s\S]*$/gi, '');
    clean = clean.replace(/<iframe\b[^>]*>[\s\S]*?(?:<\/iframe>|$)/gi, '');
    clean = clean.replace(/<object\b[^>]*>[\s\S]*?(?:<\/object>|$)/gi, '');
    clean = clean.replace(/<embed\b[^>]*>(?:[\s\S]*?<\/embed>)?/gi, '');
    clean = clean.replace(/<applet\b[^>]*>[\s\S]*?(?:<\/applet>|$)/gi, '');
    clean = clean.replace(/<form\b[^>]*>[\s\S]*?(?:<\/form>|$)/gi, '');
    clean = clean.replace(/<style\b[^>]*>[\s\S]*?(?:<\/style>|$)/gi, '');
    clean = clean.replace(/<(?:meta|base|link)\b[^>]*>/gi, '');
  }

  // 2. Remove all inline event handlers (onerror, onload, onclick, etc.), including slash-delimited attributes
  let prevEvents = '';
  while (prevEvents !== clean) {
    prevEvents = clean;
    clean = clean.replace(/([<\s/])on[a-zA-Z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  }

  // 3. Neutralize dangerous javascript:, vbscript:, and data: URIs in attributes
  // Handles entity-encoded, whitespace-obfuscated, and case-varied vectors
  clean = clean.replace(
    /\b(href|src|action|formaction|xlink:href)\s*=\s*(["'])([\s\S]*?)\2/gi,
    (match, attr, quote, val) => {
      const decoded = decodeHtmlEntities(val).replace(/[\s\x00-\x1f\x7f-\x9f]/g, '').toLowerCase();
      if (
        decoded.startsWith('javascript:') ||
        decoded.startsWith('vbscript:') ||
        decoded.startsWith('data:text/html') ||
        (attr.toLowerCase() === 'href' && decoded.startsWith('data:'))
      ) {
        return `${attr}=${quote}#${quote}`;
      }
      return match;
    }
  );

  clean = clean.replace(
    /\b(href|src|action|formaction|xlink:href)\s*=\s*([^\s'">]+)/gi,
    (match, attr, val) => {
      const decoded = decodeHtmlEntities(val).replace(/[\s\x00-\x1f\x7f-\x9f]/g, '').toLowerCase();
      if (
        decoded.startsWith('javascript:') ||
        decoded.startsWith('vbscript:') ||
        decoded.startsWith('data:text/html') ||
        (attr.toLowerCase() === 'href' && decoded.startsWith('data:'))
      ) {
        return `${attr}="#"`;
      }
      return match;
    }
  );

  return clean;
}

/**
 * Escapes HTML characters for safe code display
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * High-speed single-pass token highlighter for code blocks
 * Immune to recursive HTML tag mangling
 */
export function highlightCode(code: string, language: string = ''): string {
  const lang = language.toLowerCase().trim();
  if (!lang || lang === 'text' || lang === 'plain') {
    return escapeHtml(code);
  }

  // Token regex for single-pass lexing
  const tokenRegex = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|(["'`])(?:\\.|[^\\])*?\2|\b(\d+(?:\.\d+)?(?:e[+-]?\d+)?|0x[0-9a-fA-F]+)\b|\b(async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|from|function|if|implements|import|in|instanceof|interface|let|new|null|of|package|private|protected|pub|public|return|static|super|switch|this|throw|true|try|typeof|type|var|void|while|with|yield|fn|def|struct|impl|match|select|where)\b|\b(boolean|number|string|symbol|any|unknown|never|void|object|Promise|Array|Map|Set|Record|Error|Math|JSON|console|document|window)\b/g;

  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(code)) !== null) {
    result += escapeHtml(code.slice(lastIndex, match.index));
    lastIndex = tokenRegex.lastIndex;

    const [full, comment, stringQuote, num, keyword, builtinType] = match;
    if (comment) {
      result += `<span class="hl-comment">${escapeHtml(comment)}</span>`;
    } else if (stringQuote) {
      result += `<span class="hl-string">${escapeHtml(full)}</span>`;
    } else if (num) {
      result += `<span class="hl-number">${escapeHtml(num)}</span>`;
    } else if (keyword) {
      result += `<span class="hl-keyword">${escapeHtml(keyword)}</span>`;
    } else if (builtinType) {
      result += `<span class="hl-type">${escapeHtml(builtinType)}</span>`;
    } else {
      result += escapeHtml(full);
    }
  }

  result += escapeHtml(code.slice(lastIndex));
  return result;
}

/**
 * Renders KaTeX math formula safely
 */
export function renderMathExpression(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch (err) {
    const safeExpr = escapeHtml(expr);
    return `<span class="katex-error" title="${escapeHtml(String(err))}"><code>${safeExpr}</code></span>`;
  }
}

/**
 * Pre-processes LaTeX math formulas in Markdown source before passing to marked:
 * 1. Display math: $$ ... $$
 * 2. Inline math: $ ... $ (ignoring currency and escaped \$)
 */
export function processMathInMarkdown(markdown: string): string {
  // Protect code blocks from math extraction
  const codeBlocks: string[] = [];
  const protectedMd = markdown.replace(/(```[\s\S]*?```|`[^`\n]+`)/g, (match) => {
    codeBlocks.push(match);
    return `__CODE_BLOCK_${codeBlocks.length - 1}__`;
  });

  // Replace Display Math: $$ ... $$
  let processed = protectedMd.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    const rendered = renderMathExpression(math, true);
    return `\n\n<div class="medoc-math-display">${rendered}</div>\n\n`;
  });

  // Replace Inline Math: $...$
  // Standard math invariant: opening $ not followed by space, closing $ not preceded by space
  processed = processed.replace(/(^|[^\$\\\w])\$([^\s\$](?:[^\$\n]*?[^\s\$])?)\$(?!\d)/g, (fullMatch, prefix, math) => {
    // If it looks purely like a number (e.g. $100$), treat as currency
    if (/^\d+(?:\.\d+)?$/.test(math.trim())) {
      return fullMatch;
    }
    const rendered = renderMathExpression(math, false);
    return `${prefix}<span class="medoc-math-inline">${rendered}</span>`;
  });

  // Restore code blocks
  processed = processed.replace(/__CODE_BLOCK_(\d+)__/g, (_, idx) => {
    return codeBlocks[parseInt(idx, 10)] || '';
  });

  return processed;
}

/**
 * Transforms Markdown into semantic HTML with KaTeX, Mermaid and Syntax Highlighting
 */
export async function renderMarkdown(markdown: string, options: RenderOptions = {}): Promise<string> {
  const {
    enableKaTeX = true,
    enableMermaid = true,
    enableSyntaxHighlight = true,
  } = options;

  const { data, content, hasFrontMatter } = parseFrontMatter(markdown);
  let textToParse = hasFrontMatter && Object.keys(data).length > 0 ? content : markdown;

  // Process math before marked
  if (enableKaTeX) {
    textToParse = processMathInMarkdown(textToParse);
  }

  // Configure marked renderer
  const renderer = new marked.Renderer();

  // Custom code block rendering
  renderer.code = ({ text, lang }: { text: string; lang?: string }) => {
    const rawLang = (lang || '').trim();

    if (enableMermaid && rawLang === 'mermaid') {
      const cleanDiagram = escapeHtml(text);
      return `<div class="mermaid-container" data-raw-diagram="${cleanDiagram}">
        <div class="mermaid">${cleanDiagram}</div>
      </div>`;
    }

    const highlighted = enableSyntaxHighlight ? highlightCode(text, rawLang) : escapeHtml(text);
    const langClass = rawLang ? ` language-${rawLang}` : '';
    return `<pre class="medoc-code-block"><code class="${langClass}">${highlighted}</code></pre>`;
  };

  // Custom table styling
  renderer.table = function (token: any): string {
    let headerHtml = '';
    if (token.header) {
      headerHtml = '<tr>' + token.header.map((cell: any) => `<th>${this.parser?.parseInline(cell.tokens) || cell.text}</th>`).join('') + '</tr>';
    }
    let bodyHtml = '';
    if (token.rows) {
      bodyHtml = token.rows.map((row: any) => {
        return '<tr>' + row.map((cell: any) => `<td>${this.parser?.parseInline(cell.tokens) || cell.text}</td>`).join('') + '</tr>';
      }).join('');
    }
    return `<div class="medoc-table-wrapper"><table class="medoc-table"><thead>${headerHtml}</thead><tbody>${bodyHtml}</tbody></table></div>`;
  };

  // Custom blockquote styling
  renderer.blockquote = function (token: any): string {
    const body = this.parser?.parse(token.tokens) || token.text || '';
    return `<blockquote class="medoc-quote">${body}</blockquote>`;
  };

  marked.setOptions({
    gfm: true,
    breaks: true,
  });

  const parsed = await marked.parse(textToParse, { renderer });
  return sanitizeRenderedHtml(parsed);
}

function makeUniqueTokenPrefix(source: string, base: string): string {
  let prefix = base;
  let counter = 0;
  while (source.includes(prefix)) {
    prefix = `${base}${++counter}X`;
  }
  return prefix;
}

/**
 * Synchronously transforms Markdown (with optional YAML frontmatter, GFM tables,
 * KaTeX math, code highlighting, and safe inline HTML) into sanitized rich HTML
 * suitable for the WYSIWYG A4 paper editor and DOCX export pipeline.
 */
export function renderMarkdownToPaperHtml(markdown: string): string {
  if (!markdown || typeof markdown !== 'string') return '';

  const { data, content, hasFrontMatter } = parseFrontMatter(markdown);
  let textToParse = hasFrontMatter && Object.keys(data).length > 0 ? content : markdown;

  const codePrefix = makeUniqueTokenPrefix(textToParse, 'MEDOCCODEBLOCK');
  const mathPrefix = makeUniqueTokenPrefix(textToParse, 'MEDOCMATHTOKEN');

  const codeBlocks: string[] = [];
  textToParse = textToParse.replace(/(```[\s\S]*?```|``(?:[^`\n]|`[^`\n])*?``|`[^`\n]+`)/g, (match) => {
    const token = `${codePrefix}C${codeBlocks.length}E`;
    codeBlocks.push(match);
    return token;
  });

  const mathPlaceholders: Array<{ token: string; latex: string; displayMode: boolean }> = [];

  textToParse = textToParse.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    const token = `${mathPrefix}D${mathPlaceholders.length}E`;
    mathPlaceholders.push({ token, latex: math.trim(), displayMode: true });
    return `\n\n${token}\n\n`;
  });

  textToParse = textToParse.replace(/(^|[^\$\\\w])\$([^\s\$](?:[^\$\n]*?[^\s\$])?)\$(?!\d)/g, (fullMatch, prefix, math) => {
    if (/^\d+(?:\.\d+)?$/.test(math.trim())) {
      return fullMatch;
    }
    const token = `${mathPrefix}I${mathPlaceholders.length}E`;
    mathPlaceholders.push({ token, latex: math.trim(), displayMode: false });
    return `${prefix}${token}`;
  });

  textToParse = textToParse.replace(new RegExp(`${codePrefix}C(\\d+)E`, 'g'), (_, idx) => {
    return codeBlocks[parseInt(idx, 10)] ?? '';
  });

  const renderer = new marked.Renderer();

  renderer.code = ({ text, lang }: { text: string; lang?: string }) => {
    const rawLang = (lang || '').trim();
    if (rawLang === 'mermaid') {
      return `<div class="mermaid" style="background: #f8fafc; padding: 12px; margin: 12px 0; border: 1px solid #e2e8f0; border-radius: 6px; white-space: pre-wrap;">${escapeHtml(text)}</div>\n`;
    }
    const highlighted = highlightCode(text, rawLang);
    const langClass = rawLang ? ` language-${escapeHtmlAttr(rawLang)}` : '';
    return `<pre class="medoc-code-block"><code class="${langClass}">${highlighted}</code></pre>\n`;
  };

  renderer.table = function (token: any): string {
    let headerHtml = '';
    if (token.header) {
      headerHtml =
        '<tr>' +
        token.header
          .map((cell: any) => {
            const alignAttr = cell.align ? ` style="text-align: ${cell.align};"` : '';
            return `<th${alignAttr}>${this.parser?.parseInline(cell.tokens) ?? escapeHtml(cell.text || '')}</th>`;
          })
          .join('') +
        '</tr>';
    }
    let bodyHtml = '';
    if (token.rows) {
      bodyHtml = token.rows
        .map(
          (row: any) =>
            '<tr>' +
            row
              .map((cell: any) => {
                const alignAttr = cell.align ? ` style="text-align: ${cell.align};"` : '';
                return `<td${alignAttr}>${this.parser?.parseInline(cell.tokens) ?? escapeHtml(cell.text || '')}</td>`;
              })
              .join('') +
            '</tr>'
        )
        .join('');
    }
    return `<table class="medoc-paper-table"><thead>${headerHtml}</thead><tbody>${bodyHtml}</tbody></table>\n`;
  };

  renderer.blockquote = function (token: any): string {
    const body = this.parser?.parse(token.tokens) || token.text || '';
    return `<blockquote class="medoc-quote">${body}</blockquote>\n`;
  };

  const localMarked = new Marked({ gfm: true, breaks: true, renderer });
  const rawHtml = localMarked.parse(textToParse, { async: false }) as string;

  let safeHtml = sanitizeDocumentHtml(rawHtml);

  if (mathPlaceholders.length > 0) {
    const mathByToken = new Map<string, { latex: string; displayMode: boolean }>();
    for (const entry of mathPlaceholders) {
      mathByToken.set(entry.token, entry);
      if (entry.displayMode) {
        const rendered = renderMathExpression(entry.latex, true);
        const blockHtml = `<div class="medoc-math-display" data-latex="${escapeHtmlAttr(entry.latex)}" contenteditable="false">${rendered}</div>`;
        safeHtml = safeHtml.replace(`<p>${entry.token}</p>`, () => blockHtml);
      }
    }

    const tokenRe = new RegExp(`${mathPrefix}[DI]\\d+E`, 'g');
    safeHtml = safeHtml
      .split(/(<[^>]+>)/g)
      .map(part => {
        if (!part) return part;
        if (part.startsWith('<') && part.endsWith('>')) {
          return part.replace(tokenRe, tok => {
            const entry = mathByToken.get(tok);
            if (!entry) return tok;
            return entry.displayMode ? `$$${escapeHtmlAttr(entry.latex)}$$` : `$${escapeHtmlAttr(entry.latex)}$`;
          });
        }
        return part.replace(tokenRe, tok => {
          const entry = mathByToken.get(tok);
          if (!entry) return tok;
          const rendered = renderMathExpression(entry.latex, entry.displayMode);
          return entry.displayMode
            ? `<div class="medoc-math-display" data-latex="${escapeHtmlAttr(entry.latex)}" contenteditable="false">${rendered}</div>`
            : `<span class="medoc-math-inline" data-latex="${escapeHtmlAttr(entry.latex)}" contenteditable="false">${rendered}</span>`;
        });
      })
      .join('');
  }

  return safeHtml;
}

function readAttrValue(tagSource: string, attrName: string): string | null {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(tagSource);
  if (!match) return null;
  return match[1] ?? match[2] ?? '';
}

function findMatchingCloseTag(html: string, startPos: number, tagName: string): { openEnd: number; closeStart: number; closeEnd: number } | null {
  const lower = html.toLowerCase();
  const len = html.length;
  let pos = startPos;
  let depth = 1;
  const openPrefix = `<${tagName}`;
  const closePrefix = `</${tagName}`;

  while (pos < len && depth > 0) {
    const nextLt = lower.indexOf('<', pos);
    if (nextLt === -1) return null;

    if (lower.startsWith(closePrefix, nextLt)) {
      const after = nextLt + closePrefix.length;
      if (after < len && /[\s>]/.test(lower[after])) {
        const gt = html.indexOf('>', after);
        if (gt === -1) return null;
        depth--;
        if (depth === 0) {
          return { openEnd: startPos, closeStart: nextLt, closeEnd: gt + 1 };
        }
        pos = gt + 1;
        continue;
      }
    }

    if (lower.startsWith(openPrefix, nextLt)) {
      const after = nextLt + openPrefix.length;
      if (after < len && /[\s/>]/.test(lower[after])) {
        const gt = html.indexOf('>', after);
        if (gt === -1) return null;
        depth++;
        pos = gt + 1;
        continue;
      }
    }

    pos = nextLt + 1;
  }

  return null;
}

/**
 * Sanitizes untrusted document HTML with sanitizeDocumentHtml while safely
 * re-hydrating `.medoc-math-display` / `.medoc-math-inline` nodes from their
 * `data-latex` attributes via KaTeX (`trust: false`) so `<svg>` roots and
 * CSS layout positioning survive A4 pagination, PDF export, and doc switching.
 */
export function sanitizePaperHtmlPreservingMath(html: string): string {
  const sanitized = sanitizeDocumentHtml(html);
  if (!sanitized || (!sanitized.includes('medoc-math-display') && !sanitized.includes('medoc-math-inline'))) {
    return sanitized;
  }

  const out: string[] = [];
  let pos = 0;
  const len = sanitized.length;

  while (pos < len) {
    const ltIdx = sanitized.indexOf('<', pos);
    if (ltIdx === -1) {
      out.push(sanitized.slice(pos));
      break;
    }

    if (ltIdx > pos) {
      out.push(sanitized.slice(pos, ltIdx));
    }

    const match = /^<(div|span)(?=\s)/i.exec(sanitized.slice(ltIdx));
    if (!match) {
      out.push(sanitized[ltIdx]);
      pos = ltIdx + 1;
      continue;
    }

    const gtIdx = sanitized.indexOf('>', ltIdx + match[0].length);
    if (gtIdx === -1) {
      out.push(sanitized.slice(ltIdx));
      break;
    }

    const openTag = sanitized.slice(ltIdx, gtIdx + 1);
    const tagName = match[1].toLowerCase();
    const classAttr = readAttrValue(openTag, 'class') || '';
    const classes = classAttr.split(/\s+/);
    const isDisplay = tagName === 'div' && classes.includes('medoc-math-display');
    const isInline = tagName === 'span' && classes.includes('medoc-math-inline');
    const rawLatex = (isDisplay || isInline) ? readAttrValue(openTag, 'data-latex') : null;

    if (rawLatex !== null && rawLatex.trim() !== '') {
      const span = findMatchingCloseTag(sanitized, gtIdx + 1, tagName);
      if (span) {
        const latex = decodeXmlEntities(rawLatex);
        const rendered = renderMathExpression(latex, isDisplay);
        out.push(`${openTag}${rendered}</${tagName}>`);
        pos = span.closeEnd;
        continue;
      }
    }

    out.push(openTag);
    pos = gtIdx + 1;
  }

  return out.join('');
}

/**
 * Computes word, char, line stats and reading time estimation
 */
export function computeDocumentStats(text: string): DocumentStats {
  if (!text || text.trim() === '') {
    return {
      words: 0,
      characters: 0,
      lines: 0,
      readingTimeMinutes: 0,
    };
  }

  const lines = text.split(/\r\n|\r|\n/).length;
  const characters = text.length;

  // Strip code blocks and markdown symbols for cleaner word counting
  const cleanText = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/[#*>\-_~\[\]\(\)]/g, ' ')
    .trim();

  // Use Thai-Latin mixed word segmentation engine from core-bridge (Intl.Segmenter)
  const words = countWordsThaiMixed(cleanText);

  // Average reading speed: 200 words per minute
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));

  return {
    words,
    characters,
    lines,
    readingTimeMinutes,
  };
}
