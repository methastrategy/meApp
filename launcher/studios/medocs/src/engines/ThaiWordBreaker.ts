/**
 * @file ThaiWordBreaker.ts
 * meDocs Studio — Accurate Thai Typography & Dynamic Word Breaking Engine
 * Uses standard Intl.Segmenter with graceful fallback & HTML-safe zero-width spacing
 * 100% In-Device Memory Privacy
 */

export const ZERO_WIDTH_SPACE = '\u200B';
export const SOFT_HYPHEN = '\u00AD';

/**
 * Checks if a string contains Thai characters (\u0E00-\u0E7F)
 */
export function containsThai(text: string): boolean {
  return /[\u0E00-\u0E7F]/.test(text);
}

/**
 * Segments words using standard Intl.Segmenter for Thai ('th') and Latin
 */
export function segmentThaiWords(text: string): string[] {
  if (!text) return [];

  if (typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
    try {
      const segmenter = new (Intl as any).Segmenter(['th', 'en'], { granularity: 'word' });
      const segments: string[] = [];
      for (const seg of segmenter.segment(text)) {
        if (seg.isWordLike) {
          segments.push(seg.segment);
        }
      }
      return segments;
    } catch {
      // Fallback below
    }
  }

  // Graceful fallback for environments lacking Intl.Segmenter
  return text.split(/\s+/).filter(w => w.length > 0);
}

/**
 * Inserts zero-width spaces (\u200B) between Thai words to enable accurate browser line wrapping
 * without breaking individual syllables or tone marks incorrectly.
 */
export function insertThaiWordBreaks(text: string, breakChar: string = ZERO_WIDTH_SPACE): string {
  if (!text || !containsThai(text)) return text;

  if (typeof Intl !== 'undefined' && (Intl as any).Segmenter) {
    try {
      const segmenter = new (Intl as any).Segmenter(['th', 'en'], { granularity: 'word' });
      let result = '';
      let prevIsThaiWord = false;

      for (const seg of segmenter.segment(text)) {
        const segText: string = seg.segment;
        const isThai = containsThai(segText);
        const isWordLike = Boolean(seg.isWordLike);

        if (prevIsThaiWord && isWordLike && isThai) {
          result += breakChar;
        }

        result += segText;
        prevIsThaiWord = isWordLike && isThai;
      }
      return result;
    } catch {
      // Fallback
    }
  }

  return text;
}

/**
 * Applies zero-width break characters only into textual segments of HTML,
 * completely preserving HTML tags, attributes, and entities.
 */
export function applyThaiWordBreaksToHtml(html: string, breakChar: string = ZERO_WIDTH_SPACE): string {
  if (!html || !containsThai(html)) return html;

  // Split by HTML tags and HTML entities
  // Tag: <...> | Entity: &[a-zA-Z0-9#]+;
  const parts = html.split(/(<[^>]+>|&[a-zA-Z0-9#]+;)/g);

  return parts
    .map(part => {
      // If it's a tag or entity, leave it untouched
      if (part.startsWith('<') && part.endsWith('>')) {
        return part;
      }
      if (part.startsWith('&') && part.endsWith(';')) {
        return part;
      }
      // Process plain text
      return insertThaiWordBreaks(part, breakChar);
    })
    .join('');
}

/**
 * Removes zero-width spaces and soft hyphens to produce clean plain text
 * for saving to disk, copying, or calculating raw characters.
 */
export function stripWordBreaks(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u200B\u00AD]/g, '')
    .replace(/&(?:#8203|#x200B|shy);/gi, '');
}
