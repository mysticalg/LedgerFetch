import { afterAll, describe, expect, it } from "vitest";

import {
  extractMetadata,
  extractMetadataFromText,
  terminateOcrWorker,
} from "./extraction.js";

const reportLabInvoicePdfBase64 =
  "JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSIC9GMiAzIDAgUgo+PgplbmRvYmoKMiAwIG9iago8PAovQmFzZUZvbnQgL0hlbHZldGljYSAvRW5jb2RpbmcgL1dpbkFuc2lFbmNvZGluZyAvTmFtZSAvRjEgL1N1YnR5cGUgL1R5cGUxIC9UeXBlIC9Gb250Cj4+CmVuZG9iagozIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhLUJvbGQgL0VuY29kaW5nIC9XaW5BbnNpRW5jb2RpbmcgL05hbWUgL0YyIC9TdWJ0eXBlIC9UeXBlMSAvVHlwZSAvRm9udAo+PgplbmRvYmoKNCAwIG9iago8PAovQ29udGVudHMgOCAwIFIgL01lZGlhQm94IFsgMCAwIDU5NS4yNzU2IDg0MS44ODk4IF0gL1BhcmVudCA3IDAgUiAvUmVzb3VyY2VzIDw8Ci9Gb250IDEgMCBSIC9Qcm9jU2V0IFsgL1BERiAvVGV4dCAvSW1hZ2VCIC9JbWFnZUMgL0ltYWdlSSBdCj4+IC9Sb3RhdGUgMCAvVHJhbnMgPDwKCj4+IAogIC9UeXBlIC9QYWdlCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9QYWdlTW9kZSAvVXNlTm9uZSAvUGFnZXMgNyAwIFIgL1R5cGUgL0NhdGFsb2cKPj4KZW5kb2JqCjYgMCBvYmoKPDwKL0F1dGhvciAoYW5vbnltb3VzKSAvQ3JlYXRpb25EYXRlIChEOjIwMjYwMzMwMDk0MzAyKzAxJzAwJykgL0NyZWF0b3IgKGFub255bW91cykgL0tleXdvcmRzICgpIC9Nb2REYXRlIChEOjIwMjYwMzMwMDk0MzAyKzAxJzAwJykgL1Byb2R1Y2VyIChSZXBvcnRMYWIgUERGIExpYnJhcnkgLSBcKG9wZW5zb3VyY2VcKSkgCiAgL1N1YmplY3QgKHVuc3BlY2lmaWVkKSAvVGl0bGUgKHVudGl0bGVkKSAvVHJhcHBlZCAvRmFsc2UKPj4KZW5kb2JqCjcgMCBvYmoKPDwKL0NvdW50IDEgL0tpZHMgWyA0IDAgUiBdIC9UeXBlIC9QYWdlcwo+PgplbmRvYmoKOCAwIG9iago8PAovRmlsdGVyIFsgL0FTQ0lJODVEZWNvZGUgL0ZsYXRlRGVjb2RlIF0gL0xlbmd0aCAzODIKPj4Kc3RyZWFtCkdhczJFZDtGT2knU2MoKU1aN14kIXBhUDRPQSJTPFE1SEIiP05AO1snPCVVOVI7XWlyQiVBclNCcDcibmhnYjNgXnFgNTY9ayNcZG5OJW0rTFlSQ101Q2Y5YTlvZicxI0E5cXBHR10jOyY5MStzYC9pcU0kc0RXVFpUQi8sO1JROjVeMypTV0I/MmFJUVRsOjtXNlojPXM1LDBBXWUuJypYZ2I9JC45bC1dUSpJaF0pOWhMRTJUMWptPyJLQF5ZaXRBYj0zZUhZbDRJTV9hRzk8SFN0QlVxLS9hYDsqWVksUV9mUWAkbCJQPzcicy9WMDEpUlZMakF0JDo5KDhFKTYmYlgrNXBnZ0BQTSs4ImlmPXU+Wm07M0BhNE5AbGIjckRZOVtcRGJma2RxWWIkcHVYXWY0JFVXXjlpMUZETGhgZkBbJztSMnAobj1CTywpLUdgI086YltoOFZebz0kUlFaXEJfYV8sNV0xKFNFWjtKV09pPkRMcD0uLWA0fj5lbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA5CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDA2MSAwMDAwMCBuIAowMDAwMDAwMTAyIDAwMDAwIG4gCjAwMDAwMDAyMDkgMDAwMDAgbiAKMDAwMDAwMDMyMSAwMDAwMCBuIAowMDAwMDAwNTI0IDAwMDAwIG4gCjAwMDAwMDA1OTIgMDAwMDAgbiAKMDAwMDAwMDg1MyAwMDAwMCBuIAowMDAwMDAwOTEyIDAwMDAwIG4gCnRyYWlsZXIKPDwKL0lEIApbPDRhYjA0ZjgwNTUyNWEyMmFhNzgzZjI0MzU1ZTJmYWU5Pjw0YWIwNGY4MDU1MjVhMjJhYTc4M2YyNDM1NWUyZmFlOT5dCiUgUmVwb3J0TGFiIGdlbmVyYXRlZCBQREYgZG9jdW1lbnQgLS0gZGlnZXN0IChvcGVuc291cmNlKQoKL0luZm8gNiAwIFIKL1Jvb3QgNSAwIFIKL1NpemUgOQo+PgpzdGFydHhyZWYKMTM4NAolJUVPRgo=";

describe("extractMetadata", () => {
  it("extracts structured fields from reportlab PDFs that break the legacy parser", async () => {
    const metadata = await extractMetadata(
      Buffer.from(reportLabInvoicePdfBase64, "base64"),
      "application/pdf",
    );

    expect(metadata.strategy).toBe("pdf-text");
    expect(metadata.vendorName).toBe("LedgerFetch Test Supplies Ltd");
    expect(metadata.invoiceNumber).toBe("LF-QB-1001");
    expect(metadata.issueDate?.toISOString()).toBe("2026-03-30T00:00:00.000Z");
    expect(metadata.dueDate?.toISOString()).toBe("2026-04-13T00:00:00.000Z");
    expect(metadata.subtotal).toBe(100);
    expect(metadata.taxTotal).toBe(20);
    expect(metadata.total).toBe(120);
    expect(metadata.currency).toBe("GBP");
    expect(metadata.confidence).toBeGreaterThanOrEqual(80);
    expect(metadata.text).toContain("Supplier: LedgerFetch Test Supplies Ltd");
  });

  it("parses OCR-style text when punctuation is degraded", () => {
    const metadata = extractMetadataFromText(`Supplier Invoice

Supplier. LedgerFetch OCR Regression Ltd
Invoice Number: LF-OCR-1004

Invoice Date: 2026-03-30

Due Date: 2026-04-25
Subtotal: GBP 210.00

Tax GBP 42.00

Total GBP 252.00

Notes OCR fallback verification.
Paymentterms Net 26`);

    expect(metadata.strategy).toBe("pdf-text");
    expect(metadata.vendorName).toBe("LedgerFetch OCR Regression Ltd");
    expect(metadata.invoiceNumber).toBe("LF-OCR-1004");
    expect(metadata.issueDate?.toISOString()).toBe("2026-03-30T00:00:00.000Z");
    expect(metadata.dueDate?.toISOString()).toBe("2026-04-25T00:00:00.000Z");
    expect(metadata.subtotal).toBe(210);
    expect(metadata.taxTotal).toBe(42);
    expect(metadata.total).toBe(252);
    expect(metadata.currency).toBe("GBP");
  });

  it("drops confidence when extracted amounts do not reconcile", () => {
    const metadata = extractMetadataFromText(`Supplier Invoice

Supplier: LedgerFetch OCR Throughput Lid
Invoice Number: LF-OCR-1005
Invoice Date: 2026-03-30
Due Date: 2026-04-28
Subtotal: GBP 310.00
Tax: GBP 2.00
Total: GBP 372.00`);

    expect(metadata.subtotal).toBe(310);
    expect(metadata.taxTotal).toBe(2);
    expect(metadata.total).toBe(372);
    expect(metadata.confidence).toBeLessThan(70);
  });
});

afterAll(async () => {
  await terminateOcrWorker();
});
