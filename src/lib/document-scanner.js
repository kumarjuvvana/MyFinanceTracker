export const DOCUMENT_SCANNER_LIMITS = Object.freeze({
  maxFileBytes: 13 * 1024 * 1024,
  maxPagesPerScan: 20,
  maxImageDimension: 8000,
  maxImagePixels: 40000000,
  maxOcrTimeMs: 90000,
  maxExtractedCharacters: 50000,
});

const MIN_SELECTABLE_TEXT_LENGTH = 24;
const OCR_RENDER_SCALE = 1.6;
const SUPPORTED_IMAGE_TYPES = new Map([
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

function extensionOf(fileName) {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
}

function validateFile(file) {
  if (!(file instanceof Blob) || typeof file.name !== "string") {
    throw new Error("Choose a supported PDF or image document.");
  }
  if (file.size <= 0) throw new Error("The selected document is empty.");
  if (file.size > DOCUMENT_SCANNER_LIMITS.maxFileBytes) {
    throw new Error("This document exceeds the 13 MB local scanning limit.");
  }
  const extension = extensionOf(file.name);
  if (extension !== ".pdf" && !SUPPORTED_IMAGE_TYPES.has(extension)) {
    throw new Error("Supported scan formats are PDF, JPG, JPEG, PNG, and WebP.");
  }
  return extension;
}

function notifyProgress(options, update) {
  if (typeof options.onProgress === "function") options.onProgress(update);
}

function withTimeout(promise, message) {
  let timeoutId;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(message)), DOCUMENT_SCANNER_LIMITS.maxOcrTimeMs);
    }),
  ]).finally(() => clearTimeout(timeoutId));
}

async function createOcrWorker() {
  const { createWorker } = await import("tesseract.js");
  return createWorker("eng", 1, { logger: () => {} });
}

function makeResult(file, extension, totalPages, pageResults, warnings, options) {
  const fullText = pageResults
    .map(({ pageNumber, text: pageText }) => `Page ${pageNumber}\n${pageText}`)
    .join("\n\n");
  if (fullText.length > DOCUMENT_SCANNER_LIMITS.maxExtractedCharacters) {
    warnings.push(`Extracted text was shortened to ${DOCUMENT_SCANNER_LIMITS.maxExtractedCharacters.toLocaleString()} characters.`);
  }
  const text = fullText.slice(0, DOCUMENT_SCANNER_LIMITS.maxExtractedCharacters).trim();
  const aadhaarNumber = options.extractAadhaar ? extractAadhaarNumber(text) : null;
  const aadhaarPages = aadhaarNumber
    ? pageResults.filter((page) => extractAadhaarNumber(page.text) === aadhaarNumber)
    : [];
  const fieldConfidenceValues = aadhaarPages.flatMap((page) => {
    const wordConfidence = findAadhaarWordConfidence(page.words, aadhaarNumber);
    return wordConfidence === null && typeof page.confidence === "number" ? [page.confidence] :
      wordConfidence === null ? [] : [wordConfidence];
  });
  const aadhaarConfidence = fieldConfidenceValues.length
    ? Math.round(fieldConfidenceValues.reduce((sum, value) => sum + value, 0) / fieldConfidenceValues.length)
    : null;
  const confidences = pageResults
    .map((page) => page.confidence)
    .filter((confidence) => typeof confidence === "number");
  const confidence = confidences.length
    ? Math.round(confidences.reduce((sum, value) => sum + value, 0) / confidences.length)
    : null;
  const textDetected = Boolean(text);
  const readability = !textDetected
    ? "No text detected"
    : confidence === null
      ? text.length >= 80 ? "Readable" : "Limited text"
      : confidence >= 75 ? "Readable" : confidence >= 45 ? "Partly readable" : "Low confidence";
  if (!textDetected) {
    warnings.push("No text was detected. The document may be blank, unsupported, or too unclear for reliable reading.");
  } else if (confidence !== null && confidence < 45) {
    warnings.push("OCR confidence is low. The image may be unclear; verify all extracted text against the original.");
  }
  return {
    fileName: file.name,
    fileType: extension === ".pdf" ? "PDF" : extension.slice(1).toUpperCase(),
    totalPages,
    pagesProcessed: pageResults.length,
    textDetected,
    readability,
    confidence,
    text,
    numericValues: extractNumericValues(text),
    aadhaarNumber,
    aadhaarConfidence,
    aadhaarName: options.extractAadhaar ? extractAadhaarName(text) : null,
    aadhaarDateOfBirth: options.extractAadhaar ? extractAadhaarDateOfBirth(text) : null,
    warnings,
  };
}

function selectedPages(pageCount, requestedPages) {
  const pages = requestedPages == null
    ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : [...new Set(requestedPages)].sort((left, right) => left - right);
  if (!pages.length || pages.some((page) => !Number.isInteger(page) || page < 1 || page > pageCount)) {
    throw new Error(`Choose page numbers between 1 and ${pageCount}.`);
  }
  if (pages.length > DOCUMENT_SCANNER_LIMITS.maxPagesPerScan) {
    throw new Error(`A scan can process at most ${DOCUMENT_SCANNER_LIMITS.maxPagesPerScan} pages. Select fewer pages or split the scan.`);
  }
  return pages;
}

export function parsePageSelection(value) {
  const pages = [];
  for (const part of value.split(",").map((entry) => entry.trim()).filter(Boolean)) {
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (end < start) throw new Error("Page ranges must be in ascending order.");
      if (end - start + 1 > DOCUMENT_SCANNER_LIMITS.maxPagesPerScan) {
        throw new Error(`A scan can process at most ${DOCUMENT_SCANNER_LIMITS.maxPagesPerScan} pages.`);
      }
      for (let page = start; page <= end; page += 1) pages.push(page);
    } else if (/^\d+$/.test(part)) {
      pages.push(Number(part));
    } else {
      throw new Error("Enter page numbers such as 1,3-5.");
    }
    if (pages.length > DOCUMENT_SCANNER_LIMITS.maxPagesPerScan) {
      throw new Error(`A scan can process at most ${DOCUMENT_SCANNER_LIMITS.maxPagesPerScan} pages.`);
    }
  }
  if (!pages.length) throw new Error("Choose at least one PDF page to scan.");
  return [...new Set(pages)];
}

export function extractNumericValues(text) {
  return [...new Set(text.match(/(?:[$€£₹]\s*)?\b\d[\d,]*(?:\.\d{1,2})?\b/g) ?? [])].slice(0, 100);
}

export function extractAadhaarNumber(text) {
  const candidates = text.match(/[2-9]\d(?:[\s-]*\d)*/g) ?? [];
  for (const candidate of candidates) {
    const digits = candidate.replace(/\D/g, "");
    if (digits.length === 12) return digits;
  }
  return null;
}

function extractAadhaarName(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    const inline = /^name\s*[:\-]\s*(.{2,60})$/i.exec(lines[index]);
    if (inline) return inline[1].trim();
    if (/^name\s*[:\-]?\s*$/i.test(lines[index]) && lines[index + 1] && lines[index + 1].length <= 60) {
      return lines[index + 1];
    }
  }
  return null;
}

function extractAadhaarDateOfBirth(text) {
  const match = /(?:date\s+of\s+birth|d\.?\s*o\.?\s*b\.?)\s*[:\-]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})/i.exec(text);
  return match?.[1] ?? null;
}

function findAadhaarWordConfidence(words, aadhaarNumber) {
  if (!Array.isArray(words)) return null;
  for (let start = 0; start < words.length; start += 1) {
    let digits = "";
    const confidences = [];
    for (let index = start; index < Math.min(words.length, start + 5); index += 1) {
      const word = words[index];
      if (typeof word.text !== "string" || !/^[\d\s-]+$/.test(word.text.trim())) break;
      const wordDigits = word.text.replace(/\D/g, "");
      if (!wordDigits) continue;
      digits += wordDigits;
      if (typeof word.confidence === "number") confidences.push(word.confidence);
      if (digits.length >= 12) {
        if (digits === aadhaarNumber && confidences.length) {
          return Math.round(confidences.reduce((sum, confidence) => sum + confidence, 0) / confidences.length);
        }
        break;
      }
    }
  }
  return null;
}

export async function scanPdf(file, options = {}) {
  const extension = validateFile(file);
  if (extension !== ".pdf") throw new Error("The selected file is not a PDF.");

  const pdfjs = await import("pdfjs-dist");
  const workerAsset = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerAsset.default;
  let loadingTask;
  let pdf;
  let worker;
  const pageResults = [];
  const warnings = [];
  let totalPages = 0;
  try {
    loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    pdf = await loadingTask.promise;
    totalPages = pdf.numPages;
    const pageNumbers = selectedPages(totalPages, options.pages);
    for (let index = 0; index < pageNumbers.length; index += 1) {
      const pageNumber = pageNumbers[index];
      notifyProgress(options, { pageNumber, pagesProcessed: index, totalPages: pdf.numPages, stage: "reading" });
      const page = await pdf.getPage(pageNumber);
      let canvas;
      try {
        const content = await page.getTextContent();
        const selectableText = content.items.map((item) => "str" in item ? item.str : "").join(" ").trim();
        if (selectableText.length >= MIN_SELECTABLE_TEXT_LENGTH) {
          pageResults.push({ pageNumber, text: selectableText, confidence: null });
        } else {
          const requestedScale = options.extractAadhaar ? 2 : OCR_RENDER_SCALE;
          const originalViewport = page.getViewport({ scale: requestedScale });
          const scale = Math.min(1, DOCUMENT_SCANNER_LIMITS.maxImageDimension / Math.max(originalViewport.width, originalViewport.height));
          const viewport = page.getViewport({ scale: requestedScale * scale });
          canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d");
          if (!context) throw new Error("This browser cannot prepare a PDF page for local OCR.");
          await page.render({ canvasContext: context, viewport }).promise;
          worker ??= await createOcrWorker();
          notifyProgress(options, { pageNumber, pagesProcessed: index, totalPages, stage: "recognizing" });
          const result = await withTimeout(
            worker.recognize(canvas),
            `OCR exceeded the ${Math.round(DOCUMENT_SCANNER_LIMITS.maxOcrTimeMs / 1000)} second per-page time limit.`,
          );
          pageResults.push({
            pageNumber,
            text: result.data.text.trim() || selectableText,
            confidence: result.data.confidence,
            words: result.data.words,
          });
        }
      } finally {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
        page.cleanup();
      }
      notifyProgress(options, { pageNumber, pagesProcessed: index + 1, totalPages, stage: "complete" });
    }
  } catch (error) {
    if (error instanceof Error && /password|encrypted/i.test(error.name + " " + error.message)) {
      throw new Error("This PDF is password-protected and cannot be scanned.");
    }
    if (error instanceof Error && /page numbers|ascending order|at most \d+ pages|Choose at least one/i.test(error.message)) {
      throw error;
    }
    if (error instanceof Error && /OCR exceeded/.test(error.message)) throw error;
    throw new Error("The PDF could not be read. It may be corrupted, password-protected, or unsupported.");
  } finally {
    if (worker) await worker.terminate();
    if (pdf) await pdf.destroy();
    else if (loadingTask) await loadingTask.destroy();
  }
  if (file.size > 0 && !pageResults.length) warnings.push("No pages were processed.");
  return makeResult(file, extension, totalPages, pageResults, warnings, options);
}

export async function scanImage(file, options = {}) {
  const extension = validateFile(file);
  const contentType = SUPPORTED_IMAGE_TYPES.get(extension);
  if (!contentType) throw new Error("The selected file is not a supported image.");
  let bitmap;
  let canvas;
  let worker;
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width > DOCUMENT_SCANNER_LIMITS.maxImageDimension ||
      bitmap.height > DOCUMENT_SCANNER_LIMITS.maxImageDimension ||
      bitmap.width * bitmap.height > DOCUMENT_SCANNER_LIMITS.maxImagePixels) {
      throw new Error("This image exceeds the local scanning dimension limit (8,000 pixels per side and 40 megapixels).");
    }
    canvas = document.createElement("canvas");
    const scale = options.extractAadhaar
      ? Math.min(2, Math.max(1, 2600 / Math.max(bitmap.width, bitmap.height)))
      : 1;
    canvas.width = Math.ceil(bitmap.width * scale);
    canvas.height = Math.ceil(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot prepare the image for local OCR.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (options.extractAadhaar && canvas.width * canvas.height <= 12000000) {
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < image.data.length; index += 4) {
        image.data[index] = Math.max(0, Math.min(255, (image.data[index] - 128) * 1.15 + 128));
        image.data[index + 1] = Math.max(0, Math.min(255, (image.data[index + 1] - 128) * 1.15 + 128));
        image.data[index + 2] = Math.max(0, Math.min(255, (image.data[index + 2] - 128) * 1.15 + 128));
      }
      context.putImageData(image, 0, 0);
    }
    worker = await createOcrWorker();
    notifyProgress(options, { pageNumber: 1, pagesProcessed: 0, totalPages: 1, stage: "recognizing" });
    const result = await withTimeout(
      worker.recognize(canvas),
      `OCR exceeded the ${Math.round(DOCUMENT_SCANNER_LIMITS.maxOcrTimeMs / 1000)} second time limit.`,
    );
    notifyProgress(options, { pageNumber: 1, pagesProcessed: 1, totalPages: 1, stage: "complete" });
    return makeResult(file, extension, 1, [{
      pageNumber: 1,
      text: result.data.text.trim(),
      confidence: result.data.confidence,
      words: result.data.words,
    }], [], options);
  } catch (error) {
    if (error instanceof Error && /exceeds the local scanning dimension limit|time limit/.test(error.message)) throw error;
    throw new Error("The image could not be read. It may be empty, corrupted, or unsupported.");
  } finally {
    if (worker) await worker.terminate();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    bitmap?.close();
  }
}

export async function scanDocument(file, options = {}) {
  const extension = validateFile(file);
  return extension === ".pdf" ? scanPdf(file, options) : scanImage(file, options);
}

export async function extractText(file, options = {}) {
  const result = await scanDocument(file, options);
  return { text: result.text, warnings: result.warnings };
}

export async function analyseReadability(file, options = {}) {
  const result = await scanDocument(file, options);
  return {
    readability: result.readability,
    textDetected: result.textDetected,
    confidence: result.confidence,
    warnings: result.warnings,
  };
}
