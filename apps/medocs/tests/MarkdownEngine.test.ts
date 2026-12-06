import { describe, it, expect } from 'vitest';
import {
  renderMarkdown,
  renderMarkdownToPaperHtml,
  sanitizePaperHtmlPreservingMath,
  processMathInMarkdown,
  renderMathExpression,
  highlightCode,
  computeDocumentStats,
  escapeHtml,
} from '../src/engines/MarkdownEngine.js';

describe('meDoc Studio — MarkdownEngine', () => {
  describe('HTML Escaping & Syntax Highlighting', () => {
    it('escapes HTML characters correctly', () => {
      const raw = '<div>"Hello" & \'World\' < 10</div>';
      const escaped = escapeHtml(raw);
      expect(escaped).toBe('&lt;div&gt;&quot;Hello&quot; &amp; &#39;World&#39; &lt; 10&lt;/div&gt;');
    });

    it('highlights keywords, strings, comments and numbers in code', () => {
      const code = 'const count = 42; // number of items\nreturn "success";';
      const highlighted = highlightCode(code, 'typescript');
      expect(highlighted).toContain('<span class="hl-keyword">const</span>');
      expect(highlighted).toContain('<span class="hl-number">42</span>');
      expect(highlighted).toContain('<span class="hl-comment">// number of items</span>');
      expect(highlighted).toContain('<span class="hl-keyword">return</span>');
      expect(highlighted).toContain('<span class="hl-string">&quot;success&quot;</span>');
    });

    it('returns escaped plain text when language is unknown or text', () => {
      const plain = 'Just plain text without syntax';
      expect(highlightCode(plain, 'text')).toBe(plain);
    });
  });

  describe('KaTeX Mathematical Typography', () => {
    it('renders inline math with katex classes', () => {
      const inlineMath = renderMathExpression('E = mc^2', false);
      expect(inlineMath).toContain('katex');
      expect(inlineMath).toContain('mord');
    });

    it('renders display block math with displayMode=true', () => {
      const displayMath = renderMathExpression('\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}', true);
      expect(displayMath).toContain('katex-display');
    });

    it('processes display math in markdown into container divs', () => {
      const md = '# Title\n\n$$\\frac{a}{b}$$\n\nEnd.';
      const processed = processMathInMarkdown(md);
      expect(processed).toContain('class="medoc-math-display"');
    });

    it('processes inline math into inline spans while ignoring currency', () => {
      const md = 'The price is $100 and formula is $x + y = z$.';
      const processed = processMathInMarkdown(md);
      expect(processed).toContain('$100');
      expect(processed).toContain('class="medoc-math-inline"');
    });

    it('protects code blocks from accidental math replacement', () => {
      const md = '```\nconst $a = 1;\nconst $b = 2;\n```';
      const processed = processMathInMarkdown(md);
      expect(processed).toContain('const $a = 1;');
    });
  });

  describe('Markdown Parsing & Integration', () => {
    it('renders headings, paragraphs, and lists into semantic HTML', async () => {
      const md = '# Main Title\n\nParagraph text.\n\n- Item 1\n- Item 2';
      const html = await renderMarkdown(md);
      expect(html).toContain('Main Title</h1>');
      expect(html).toContain('<p>Paragraph text.</p>');
      expect(html).toContain('<li>Item 1</li>');
    });

    it('renders tables with wrapper and custom styling classes', async () => {
      const tableMd = '| Head 1 | Head 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |';
      const html = await renderMarkdown(tableMd);
      expect(html).toContain('class="medoc-table-wrapper"');
      expect(html).toContain('class="medoc-table"');
    });

    it('renders blockquotes with medoc-quote class', async () => {
      const quoteMd = '> Important note here.';
      const html = await renderMarkdown(quoteMd);
      expect(html).toContain('class="medoc-quote"');
    });

    it('renders mermaid code blocks into diagram containers', async () => {
      const mermaidMd = '```mermaid\ngraph TD\n  A --> B\n```';
      const html = await renderMarkdown(mermaidMd);
      expect(html).toContain('class="mermaid-container"');
      expect(html).toContain('class="mermaid"');
    });
  });

  describe('Telemetry & Stats Computation', () => {
    it('computes word count, character count, lines, and reading time', () => {
      const text = '# Chapter 1\n\nThis is a sample document for testing word telemetry.\nLine 3 here.';
      const stats = computeDocumentStats(text);
      expect(stats.words).toBeGreaterThan(5);
      expect(stats.lines).toBe(4);
      expect(stats.characters).toBe(text.length);
      expect(stats.readingTimeMinutes).toBeGreaterThanOrEqual(1);
    });

    it('computes word count accurately for mixed Thai and Latin text using Intl.Segmenter', () => {
      // "สวัสดีครับชาวไทยทุกคน" contains 6 segmented Thai words
      const thaiText = 'สวัสดีครับชาวไทยทุกคน Hello World';
      const stats = computeDocumentStats(thaiText);
      expect(stats.words).toBe(8); // 6 Thai words + 2 English words
    });

    it('returns 0 for empty or whitespace-only documents', () => {
      const stats = computeDocumentStats('   \n  \t ');
      expect(stats.words).toBe(0);
      expect(stats.lines).toBe(0);
      expect(stats.readingTimeMinutes).toBe(0);
    });
  });

  describe('XSS Defense & HTML Sanitization', () => {
    it('strips malicious script tags, iframes, and inline event handlers from rendered markdown', async () => {
      const maliciousMd = '# Safe Heading\n\n<script>alert("hacked")</script>\n\n<img src="x" onerror="stealCookies()">\n\n[Click me](javascript:evil())';
      const rendered = await renderMarkdown(maliciousMd);

      expect(rendered).toContain('Safe Heading');
      expect(rendered).not.toContain('<script>');
      expect(rendered).not.toContain('alert("hacked")');
      expect(rendered).not.toContain('onerror=');
      expect(rendered).not.toContain('javascript:');
    });

    it('neutralizes unclosed script tags, nested event handlers, and dangerous data:text/html URIs', async () => {
      const complexXss = `
<script src="https://evil.example.com/payload.js"
<iframe src="https://evil.example.com/steal">
<svg/onload="maliciousFn()">
<a href="  JAVASCRIPT:alert('bypass')">Bypass</a>
<object data="data:text/html,<script>alert(1)</script>"></object>
`;
      const rendered = await renderMarkdown(complexXss);
      expect(rendered).not.toContain('payload.js');
      expect(rendered).not.toContain('<iframe');
      expect(rendered).not.toContain('onload=');
      expect(rendered).not.toContain('JAVASCRIPT:');
      expect(rendered).not.toContain('<object');
    });
  });

  describe('Synchronous Paper WYSIWYG Conversion (renderMarkdownToPaperHtml)', () => {
    it('strips YAML frontmatter and renders GFM tables, blockquotes, KaTeX math, and safe HTML', () => {
      const md = `---
title: Welcome to meDocs Studio
tags: [markdown, katex]
---

# หัวข้อหลัก

> **หมายเหตุ** สำคัญ

---

ราคา $100 และสมการ $E = mc^2$

$$f(x) = \\frac{1}{\\sigma \\sqrt{2\\pi}}$$

| คอลัมน์ 1 | คอลัมน์ 2 |
| :--- | ---: |
| **ค่าแรก** | 100 |

<div align="center">

ข้อความกลาง

</div>`;

      const html = renderMarkdownToPaperHtml(md);
      expect(html).not.toContain('title: Welcome');
      expect(html).not.toContain('tags:');
      expect(html).toContain('<h1>หัวข้อหลัก</h1>');
      expect(html).toContain('<blockquote class="medoc-quote">');
      expect(html).toContain('<strong>หมายเหตุ</strong>');
      expect(html).toContain('<hr>');
      expect(html).toContain('$100');
      expect(html).toContain('class="medoc-math-inline"');
      expect(html).toContain('class="medoc-math-display"');
      expect(html).toContain('data-latex="E = mc^2"');
      expect(html).toContain('<table class="medoc-paper-table">');
      expect(html).toContain('<strong>ค่าแรก</strong>');
      expect(html).toContain('<div align="center">');
      expect(html).not.toContain('**');
      expect(html).not.toContain('$$');
    });

    it('preserves KaTeX structural SVG/style layout while neutralizing XSS payloads', () => {
      const md = `# Safe

$$\\sqrt{x + 1}$$

<script>alert('xss')</script>
<script>alert("$$y^2$$")</script>
<img src="x" onerror="alert(2)" alt="$a$" />

[bad](javascript:alert(3))
<iframe src="https://evil.com">bad</iframe>`;

      const html = renderMarkdownToPaperHtml(md);
      expect(html).toContain('<h1>Safe</h1>');
      expect(html).toContain('class="medoc-math-display"');
      expect(html).toContain('top:');
      expect(html).not.toContain('<script');
      expect(html).not.toContain('alert(');
      expect(html).not.toContain('onerror');
      expect(html).not.toContain('javascript:');
      expect(html).not.toContain('<iframe');
      expect(html).toContain('alt="$a$"');
    });

    it('returns empty string for empty input and preserves code spans with dollar signs', () => {
      expect(renderMarkdownToPaperHtml('')).toBe('');
      const codeHtml = renderMarkdownToPaperHtml('Use `$x$` and `` `$y$` `` in code.');
      expect(codeHtml).toContain('<code>$x$</code>');
      expect(codeHtml).toContain('<code>`$y$`</code>');
      expect(codeHtml).not.toContain('medoc-math-inline');
    });

    it('re-hydrates KaTeX SVG and positioning safely across sanitization while blocking injected payloads', () => {
      const html = renderMarkdownToPaperHtml('Inline $E=mc^2$ and $$\\sqrt{x+1}$$');
      const dirty =
        html +
        '<div class="medoc-math-display" onclick="alert(1)" data-latex="\\frac{a}{b}"><script>alert(2)</script><img src="x" onerror="alert(3)"></div>' +
        '<span class="medoc-math-inline" data-latex="<script>alert(4)</script>">xss</span>' +
        '<span class="medoc-math-inline" data-latex="\\href{javascript:alert(5)}{bad}">xss</span>';

      const clean = sanitizePaperHtmlPreservingMath(dirty);
      expect(clean).toContain('<svg');
      expect(clean).toContain('top:');
      expect(clean).not.toContain('onclick');
      expect(clean).not.toContain('onerror');
      expect(clean).not.toContain('<script');
      expect(clean).not.toMatch(/href\s*=/i);
    });
  });
});
