export interface DocumentScanProgress {
  pageNumber: number;
  pagesProcessed: number;
  totalPages: number;
  stage: "reading" | "recognizing" | "complete";
}

export interface DocumentScanResult {
  fileName: string;
  fileType: string;
  totalPages: number;
  pagesProcessed: number;
  textDetected: boolean;
  readability: string;
  confidence: number | null;
  text: string;
  numericValues: string[];
  aadhaarNumber: string | null;
  aadhaarConfidence: number | null;
  aadhaarName: string | null;
  aadhaarDateOfBirth: string | null;
  warnings: string[];
}

export interface DocumentScanOptions {
  pages?: number[] | null;
  extractAadhaar?: boolean;
  onProgress?: (progress: DocumentScanProgress) => void;
}

export const DOCUMENT_SCANNER_LIMITS: Readonly<{
  maxFileBytes: number;
  maxPagesPerScan: number;
  maxImageDimension: number;
  maxImagePixels: number;
  maxOcrTimeMs: number;
  maxExtractedCharacters: number;
}>;

export function parsePageSelection(value: string): number[];
export function extractNumericValues(text: string): string[];
export function extractAadhaarNumber(text: string): string | null;
export function scanPdf(file: File, options?: DocumentScanOptions): Promise<DocumentScanResult>;
export function scanImage(file: File, options?: DocumentScanOptions): Promise<DocumentScanResult>;
export function scanDocument(file: File, options?: DocumentScanOptions): Promise<DocumentScanResult>;
export function extractText(file: File, options?: DocumentScanOptions): Promise<{ text: string; warnings: string[] }>;
export function analyseReadability(file: File, options?: DocumentScanOptions): Promise<{
  readability: string;
  textDetected: boolean;
  confidence: number | null;
  warnings: string[];
}>;
