/**
 * Shared XSS, 0-PII (152-ФЗ), and CSV formula-injection sanitization utilities.
 * Re-exported from the single pure-ESM source of truth (sanitizeCore.mjs)
 * also imported directly by scripts/mock_ofd_server.mjs.
 */
export {
  escapeCsvCell,
  escapeHtml,
  formatCsvNumber,
  isValidOperationId,
  isValidReceiptHash,
  OP_ID_RE,
  RECEIPT_HASH_RE,
  sanitizeRegionId,
  stripPiiFromText,
} from "./sanitizeCore.mjs";
