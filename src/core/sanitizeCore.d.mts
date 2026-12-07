export declare const OP_ID_RE: RegExp;
export declare const RECEIPT_HASH_RE: RegExp;
export declare function isValidOperationId(raw: unknown): boolean;
export declare function isValidReceiptHash(raw: unknown): boolean;
export declare function sanitizeRegionId(raw: unknown): string;
export declare function escapeHtml(raw: unknown): string;
export declare function stripPiiFromText(raw: unknown): string;
export declare function escapeCsvCell(value: string | number): string;
export declare function formatCsvNumber(value: number, decimals?: number): string;
