import { createCanvas } from "@napi-rs/canvas";
import { DateTime } from "luxon";
import pdfParse from "pdf-parse";
import { getDocument, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";
import Tesseract from "tesseract.js";

export type ExtractedMetadata = {
  strategy: "pdf-text" | "pdf-legacy" | "pdf-ocr" | "image-ocr";
  text: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  issueDate: Date | null;
  dueDate: Date | null;
  subtotal: number | null;
  taxTotal: number | null;
  total: number | null;
  currency: string | null;
  confidence: number;
};

const OCR_RENDER_SCALE = 5;

type OcrWorker = Awaited<ReturnType<typeof Tesseract.createWorker>>;

const parseAmount = (value: string) => {
  const normalized = value.replace(/[^0-9.,-]/g, "").replace(/,/g, "");
  if (!normalized) {
    return null;
  }

  const amount = Number.parseFloat(normalized);
  return Number.isFinite(amount) ? amount : null;
};

const amountsReconcile = (
  subtotal: number | null,
  taxTotal: number | null,
  total: number | null,
) => {
  if (subtotal == null || taxTotal == null || total == null) {
    return true;
  }

  return Math.abs(subtotal + taxTotal - total) < 0.02;
};

const parseDateValue = (value: string) => {
  const candidates = [
    "d/M/yyyy",
    "dd/MM/yyyy",
    "M/d/yyyy",
    "MM/dd/yyyy",
    "yyyy-MM-dd",
    "d MMM yyyy",
    "dd MMM yyyy",
    "MMM d, yyyy",
    "MMMM d, yyyy",
  ];

  for (const format of candidates) {
    const parsed = DateTime.fromFormat(value.trim(), format, { zone: "utc" });
    if (parsed.isValid) {
      return parsed.toJSDate();
    }
  }

  const iso = DateTime.fromISO(value.trim(), { zone: "utc" });
  return iso.isValid ? iso.toJSDate() : null;
};

const deduceCurrency = (text: string) => {
  if (text.includes("GBP") || text.includes("Â£")) {
    return "GBP";
  }
  if (text.includes("EUR") || text.includes("â‚¬")) {
    return "EUR";
  }
  if (text.includes("USD") || text.includes("$")) {
    return "USD";
  }
  return null;
};

const isPlausibleLabelValue = (label: string, value: string) => {
  const normalizedLabel = label.toLowerCase();
  const normalizedValue = value.trim();

  if (!normalizedValue) {
    return false;
  }

  if (["vendor", "supplier", "from"].includes(normalizedLabel)) {
    if (/^invoice$/i.test(normalizedValue)) {
      return false;
    }
    return (
      normalizedValue.split(/\s+/).length >= 2 || normalizedValue.length >= 12
    );
  }

  if (normalizedLabel.includes("date")) {
    return /[\d][\d./-]*\d|[A-Za-z]{3,}/.test(normalizedValue);
  }

  if (
    [
      "subtotal",
      "vat",
      "tax",
      "sales tax",
      "total",
      "amount due",
      "grand total",
    ].includes(normalizedLabel)
  ) {
    return /[$£€A-Z]{0,4}\s*[\dOIil][\dOIil,.\s-]*/i.test(normalizedValue);
  }

  return true;
};

const extractFieldByLabel = (text: string, labels: string[]) => {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    for (const label of labels) {
      const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const patterns = [
        new RegExp(`^${escapedLabel}\\s*[:#.-]\\s*(.+)$`, "i"),
        new RegExp(`^${escapedLabel}\\s{2,}(.+)$`, "i"),
        new RegExp(`^${escapedLabel}\\t+(.+)$`, "i"),
        new RegExp(`^${escapedLabel}(?:\\s*[:#.-])?\\s+(.+)$`, "i"),
      ];

      for (const pattern of patterns) {
        const match = line.match(pattern);
        const value = match?.[1]?.trim();
        if (value && isPlausibleLabelValue(label, value)) {
          return value;
        }
      }
    }
  }

  return null;
};

const normalizeExtractedText = (text: string) =>
  text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const formatExtractionError = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const hasSyncReadyFields = (metadata: Pick<
  ExtractedMetadata,
  "vendorName" | "invoiceNumber" | "total" | "confidence"
>) =>
  Boolean(
    metadata.vendorName &&
      metadata.invoiceNumber &&
      metadata.total != null &&
      metadata.confidence >= 70,
  );

let ocrWorkerPromise: Promise<OcrWorker> | null = null;

const getOcrWorker = async () => {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const worker = await Tesseract.createWorker("eng", 1, {
        logger: () => {},
      });
      await worker.setParameters({
        preserve_interword_spaces: "1",
        tessedit_pageseg_mode: "6",
      });
      return worker;
    })().catch((error) => {
      ocrWorkerPromise = null;
      throw error;
    });
  }

  return ocrWorkerPromise;
};

export const terminateOcrWorker = async () => {
  if (!ocrWorkerPromise) {
    return;
  }

  const workerPromise = ocrWorkerPromise;
  ocrWorkerPromise = null;

  try {
    const worker = await workerPromise;
    await worker.terminate();
  } catch {
    // Ignore OCR worker shutdown errors during process teardown.
  }
};

const extractPdfTextWithPdfJs = async (buffer: Buffer) => {
  const pdf = await getDocument({
    data: new Uint8Array(buffer),
    verbosity: VerbosityLevel.ERRORS,
  }).promise;

  try {
    const pageTexts: string[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);

      try {
        const content = await page.getTextContent();
        const lines: string[] = [];
        let currentLine: string[] = [];
        let currentY: number | null = null;

        for (const item of content.items) {
          if (!("str" in item)) {
            continue;
          }

          const segment = item.str.trim();
          if (!segment) {
            continue;
          }

          const itemY =
            "transform" in item && Array.isArray(item.transform)
              ? Number(item.transform[5])
              : null;

          if (
            currentLine.length > 0 &&
            currentY != null &&
            itemY != null &&
            Math.abs(itemY - currentY) > 0.5
          ) {
            lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
            currentLine = [];
          }

          currentLine.push(segment);
          if (itemY != null) {
            currentY = itemY;
          }
        }

        if (currentLine.length > 0) {
          lines.push(currentLine.join(" ").replace(/\s+/g, " ").trim());
        }

        pageTexts.push(lines.join("\n"));
      } finally {
        page.cleanup();
      }
    }

    return normalizeExtractedText(pageTexts.filter(Boolean).join("\n"));
  } finally {
    await pdf.destroy();
  }
};

const extractPdfTextWithOcr = async (buffer: Buffer) => {
  const pdf = await getDocument({
    data: new Uint8Array(buffer),
    verbosity: VerbosityLevel.ERRORS,
  }).promise;

  try {
    const worker = await getOcrWorker();
    const pageTexts: string[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);

      try {
        const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });
        const canvas = createCanvas(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        );
        const context = canvas.getContext("2d");

        await page.render({
          canvasContext: context,
          viewport,
        }).promise;

        const png = await canvas.encode("png");
        const result = await worker.recognize(png);
        pageTexts.push(result.data.text ?? "");

        const partialText = normalizeExtractedText(pageTexts.join("\n"));
        if (partialText && hasSyncReadyFields(extractMetadataFromText(partialText))) {
          return partialText;
        }
      } finally {
        page.cleanup();
      }
    }

    return normalizeExtractedText(pageTexts.join("\n"));
  } finally {
    await pdf.destroy();
  }
};

const extractPdfText = async (
  buffer: Buffer,
): Promise<{ strategy: ExtractedMetadata["strategy"]; text: string }> => {
  let modernError: unknown;
  let legacyError: unknown;

  try {
    const text = await extractPdfTextWithPdfJs(buffer);
    if (text) {
      return { strategy: "pdf-text", text };
    }
    modernError = new Error("pdfjs-dist extracted no text");
  } catch (error) {
    modernError = error;
  }

  try {
    const parsed = await pdfParse(buffer);
    const text = normalizeExtractedText(parsed.text ?? "");
    if (text) {
      return { strategy: "pdf-legacy", text };
    }
    legacyError = new Error("pdf-parse extracted no text");
  } catch (error) {
    legacyError = error;
  }

  try {
    const ocrText = await extractPdfTextWithOcr(buffer);
    if (ocrText) {
      return { strategy: "pdf-ocr", text: ocrText };
    }
    throw new Error("OCR fallback extracted no text");
  } catch (ocrError) {
    throw new Error(
      `Unable to extract PDF text. Modern parser: ${formatExtractionError(modernError)}. Legacy parser: ${formatExtractionError(legacyError)}. OCR fallback: ${formatExtractionError(ocrError)}`,
    );
  }
};

export const extractMetadataFromText = (text: string): ExtractedMetadata => {
  const normalizedText = normalizeExtractedText(text);
  const vendorName =
    extractFieldByLabel(normalizedText, ["Vendor", "Supplier", "From"]) ??
    normalizedText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 3 && /[a-z]/i.test(line)) ??
    null;

  const invoiceNumber = extractFieldByLabel(normalizedText, [
    "Invoice Number",
    "Invoice No",
    "Invoice #",
    "Receipt Number",
  ]);

  const issueDateRaw = extractFieldByLabel(normalizedText, [
    "Invoice Date",
    "Issue Date",
    "Date",
    "Receipt Date",
  ]);
  const dueDateRaw = extractFieldByLabel(normalizedText, [
    "Due Date",
    "Payment Due",
  ]);
  const subtotalRaw = extractFieldByLabel(normalizedText, ["Subtotal"]);
  const taxRaw = extractFieldByLabel(normalizedText, ["VAT", "Tax", "Sales Tax"]);
  const totalRaw = extractFieldByLabel(normalizedText, [
    "Total",
    "Amount Due",
    "Grand Total",
  ]);
  const issueDate = issueDateRaw ? parseDateValue(issueDateRaw) : null;
  const dueDate = dueDateRaw ? parseDateValue(dueDateRaw) : null;
  const subtotal = subtotalRaw ? parseAmount(subtotalRaw) : null;
  const taxTotal = taxRaw ? parseAmount(taxRaw) : null;
  const total = totalRaw ? parseAmount(totalRaw) : null;
  const datesAreOrdered =
    issueDate == null || dueDate == null || dueDate.getTime() >= issueDate.getTime();

  let confidence = 20;
  if (vendorName) confidence += 20;
  if (invoiceNumber) confidence += 20;
  if (issueDateRaw) confidence += 10;
  if (totalRaw) confidence += 20;
  if (subtotalRaw) confidence += 10;
  if (!amountsReconcile(subtotal, taxTotal, total)) {
    confidence = Math.min(confidence, 60);
  }
  if (!datesAreOrdered) {
    confidence = Math.min(confidence, 60);
  }

  return {
    strategy: "pdf-text",
    text: normalizedText,
    vendorName,
    invoiceNumber,
    issueDate,
    dueDate,
    subtotal,
    taxTotal,
    total,
    currency: deduceCurrency(normalizedText),
    confidence: Math.min(confidence, 95),
  };
};

export const extractMetadata = async (
  buffer: Buffer,
  mimeType: string,
): Promise<ExtractedMetadata> => {
  if (mimeType.includes("pdf")) {
    const extracted = await extractPdfText(buffer);
    return {
      ...extractMetadataFromText(extracted.text),
      strategy: extracted.strategy,
    };
  }

  const worker = await getOcrWorker();
  const result = await worker.recognize(buffer);
  return {
    ...extractMetadataFromText(result.data.text ?? ""),
    strategy: "image-ocr",
  };
};
