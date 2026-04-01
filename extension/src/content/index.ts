import { defaultConnectors, matchesHostPattern } from "@ledgerfetch/shared";

import { backgroundRequest } from "../lib/runtime";

const connector = defaultConnectors.find((candidate) =>
  candidate.hostPatterns.some((pattern) => matchesHostPattern(location.href, pattern)),
);

const overlayId = "ledgerfetch-capture-overlay";

if (connector && !document.getElementById(overlayId)) {
  const overlay = document.createElement("button");
  overlay.id = overlayId;
  overlay.textContent = "Save invoice to LedgerFetch";
  overlay.style.position = "fixed";
  overlay.style.bottom = "20px";
  overlay.style.right = "20px";
  overlay.style.zIndex = "2147483647";
  overlay.style.background = "#d7ff6f";
  overlay.style.color = "#12110f";
  overlay.style.border = "none";
  overlay.style.borderRadius = "999px";
  overlay.style.padding = "12px 18px";
  overlay.style.font = "700 14px 'Space Grotesk', sans-serif";
  overlay.style.boxShadow = "0 18px 40px rgba(0, 0, 0, 0.22)";

  overlay.addEventListener("click", async () => {
    overlay.textContent = "Capturing...";

    try {
      const invoiceLink = connector.selectorHints.invoiceLinks
        .flatMap((selector) => Array.from(document.querySelectorAll<HTMLAnchorElement>(selector)))
        .find((element) => element.href);

      let fileName = `${connector.code}-capture.html`;
      let mimeType = "text/html";
      let buffer: ArrayBuffer;
      let captureMethod = "HTML_TO_PDF";

      if (invoiceLink?.href) {
        const response = await fetch(invoiceLink.href, {
          credentials: "include",
        });
        const blob = await response.blob();
        buffer = await blob.arrayBuffer();
        fileName = invoiceLink.href.split("/").pop() || `${connector.code}-invoice.pdf`;
        mimeType = blob.type || "application/pdf";
        captureMethod = "PDF_DOWNLOAD";
      } else {
        buffer = new TextEncoder().encode(document.documentElement.outerHTML).buffer;
      }

      await backgroundRequest({
        type: "capture/upload",
        payload: {
          fileName,
          mimeType,
          bytes: Array.from(new Uint8Array(buffer)),
          metadata: {
            connectorCode: connector.code,
            sourceUrl: location.href,
            captureMethod,
            captureEvidence: {
              pageTitle: document.title,
              hostname: location.hostname,
            },
          },
        },
      });

      overlay.textContent = "Captured";
      setTimeout(() => {
        overlay.textContent = "Save invoice to LedgerFetch";
      }, 1400);
    } catch (error) {
      overlay.textContent =
        error instanceof Error ? `Capture failed: ${error.message}` : "Capture failed";
      setTimeout(() => {
        overlay.textContent = "Save invoice to LedgerFetch";
      }, 2200);
    }
  });

  document.body.appendChild(overlay);
}
