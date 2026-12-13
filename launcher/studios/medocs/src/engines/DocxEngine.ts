/**
 * @file DocxEngine.ts
 * Native OpenXML (.docx) Facade for meDocs Studio
 * Re-exports pure-TS XML Parser & Builder with 100% in-device client-side processing.
 */

export {
  exportHtmlToDocx,
  type DocxMetadata,
  type DocxExportOptions,
} from './DocxXmlBuilder.js';

export {
  parseDocxToHtml,
  parseDocxPackage,
  type ParsedDocxResult,
} from './DocxXmlParser.js';
