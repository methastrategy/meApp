export interface PageNumbering {
  start: number;
  hideCover: boolean;
}

export interface FirstPageParts {
  headerHtml: string;
  footerHtml: string;
}

export const MAX_PAGE_NUMBER_START = 32767;
export const PAGE_FIELD_HTML = '<span data-page-number="true">เลขหน้า</span>';
export const PAGE_FIELD_SELECTOR = '[data-page-number="true"]';

export function isPageNumberStart(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_PAGE_NUMBER_START;
}

export function hasPageField(html = ''): boolean {
  return /\bdata-page-number\s*=\s*["']true["']/i.test(html);
}

export function wordSectionStart(numbering: PageNumbering): number {
  return numbering.start - (numbering.hideCover ? 1 : 0);
}
