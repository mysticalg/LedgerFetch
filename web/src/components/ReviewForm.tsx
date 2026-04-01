import { useEffect, useMemo, useState } from "react";

import {
  buildDocumentReadinessIssues,
  type ReviewDocumentInput,
} from "@ledgerfetch/shared";

import { fetchDocument } from "../lib/api";
import {
  buildActorLabel,
  buildFieldEvidence,
  buildReviewHighlightTerms,
  buildTimelineDescription,
  buildTimelineTitle,
  buildVendorMemorySummary,
} from "../lib/review-insights";

const shiftDateByDays = (value: string, days: number) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const HighlightedText = ({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) => {
  if (!terms.length) {
    return <>{text}</>;
  }

  const escapedTerms = [...terms]
    .filter((term) => term.trim().length >= 2)
    .sort((left, right) => right.length - left.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  if (!escapedTerms.length) {
    return <>{text}</>;
  }

  const pattern = new RegExp(`(${escapedTerms.join("|")})`, "gi");
  const segments = text.split(pattern);

  return (
    <>
      {segments.map((segment, index) =>
        index % 2 === 1 ? (
          <mark key={`${segment}-${index}`}>{segment}</mark>
        ) : (
          <span key={`${segment}-${index}`}>{segment}</span>
        ),
      )}
    </>
  );
};

const SourceViewer = ({
  detail,
  highlightTerms,
  fieldEvidence,
}: {
  detail: Awaited<ReturnType<typeof fetchDocument>>;
  highlightTerms: string[];
  fieldEvidence: Array<{
    label: string;
    value: string | null;
    snippet: string | null;
  }>;
}) => {
  const sourceFile = detail.files.find((file) => file.kind === "SOURCE") ?? detail.files[0];
  const mimeType = sourceFile?.mimeType ?? "";
  const viewerUrl =
    sourceFile?.url && mimeType.includes("pdf") ? `${sourceFile.url}#toolbar=0&navpanes=0` : sourceFile?.url ?? null;
  const canEmbedPdf = Boolean(viewerUrl && mimeType.includes("pdf"));
  const canEmbedImage = Boolean(sourceFile?.url && mimeType.startsWith("image/"));

  return (
    <div className="source-panel">
      <div className="source-viewer-card">
        <div className="source-viewer-header">
          <div>
            <span className="meta-label">Source proof</span>
            <strong>{sourceFile?.fileName ?? detail.sourcePageTitle ?? "Source file"}</strong>
          </div>
          {sourceFile?.url ? (
            <a href={sourceFile.url} rel="noreferrer" target="_blank">
              Open raw file
            </a>
          ) : null}
        </div>

        {canEmbedPdf ? (
          <iframe className="source-frame" src={viewerUrl ?? undefined} title="Source document preview" />
        ) : canEmbedImage ? (
          <img
            alt={sourceFile?.fileName ?? "Source document preview"}
            className="source-image"
            src={sourceFile?.url ?? undefined}
          />
        ) : (
          <div className="source-fallback">
            <p className="feedback">
              Inline preview is not available for this file type.
            </p>
          </div>
        )}
      </div>

      {fieldEvidence.length > 0 ? (
        <div className="issue-block">
          <span className="meta-label">Field evidence</span>
          <div className="evidence-grid">
            {fieldEvidence.map((item) => (
              <div className="evidence-card" key={item.label}>
                <strong>{item.label}</strong>
                <p className="feedback">{item.value ?? "Not set"}</p>
                <p className="evidence-snippet">
                  {item.snippet ? (
                    <HighlightedText text={item.snippet} terms={highlightTerms} />
                  ) : (
                    "Not found in text preview"
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {detail.extractedData?.textPreview ? (
        <div className="issue-block">
          <span className="meta-label">Text preview</span>
          <pre className="text-preview source-text-preview">
            <HighlightedText
              text={detail.extractedData.textPreview}
              terms={highlightTerms}
            />
          </pre>
        </div>
      ) : null}
    </div>
  );
};

export const ReviewForm = ({
  detail,
  errorMessage,
  isSubmitting,
  onSubmit,
}: {
  detail: Awaited<ReturnType<typeof fetchDocument>>;
  errorMessage: string | null;
  isSubmitting: boolean;
  onSubmit: (payload: ReviewDocumentInput) => void;
}) => {
  const [vendorName, setVendorName] = useState(detail.vendorName ?? "");
  const [invoiceNumber, setInvoiceNumber] = useState(detail.invoiceNumber ?? "");
  const [issueDate, setIssueDate] = useState(detail.issueDate?.slice(0, 10) ?? "");
  const [dueDate, setDueDate] = useState(detail.dueDate?.slice(0, 10) ?? "");
  const [subtotal, setSubtotal] = useState(detail.subtotal ?? "");
  const [taxTotal, setTaxTotal] = useState(detail.taxTotal ?? "");
  const [total, setTotal] = useState(detail.total ?? "");
  const [currency, setCurrency] = useState(detail.currency ?? "");
  const [clientTag, setClientTag] = useState(detail.clientTag ?? "");
  const [syncDestination, setSyncDestination] = useState(detail.syncDestination ?? "CSV");
  const extractedIssues = detail.extractedData?.reviewIssues ?? [];
  const duplicate = detail.extractedData?.duplicate;

  useEffect(() => {
    setVendorName(detail.vendorName ?? "");
    setInvoiceNumber(detail.invoiceNumber ?? "");
    setIssueDate(detail.issueDate?.slice(0, 10) ?? "");
    setDueDate(detail.dueDate?.slice(0, 10) ?? "");
    setSubtotal(detail.subtotal ?? "");
    setTaxTotal(detail.taxTotal ?? "");
    setTotal(detail.total ?? "");
    setCurrency(detail.currency ?? "");
    setClientTag(detail.clientTag ?? "");
    setSyncDestination(detail.syncDestination ?? "CSV");
  }, [detail]);

  const readyIssues = useMemo(
    () =>
      buildDocumentReadinessIssues({
        vendorName,
        invoiceNumber,
        issueDate: issueDate || null,
        dueDate: dueDate || null,
        subtotal: subtotal || null,
        taxTotal: taxTotal || null,
        total: total || null,
      }),
    [dueDate, invoiceNumber, issueDate, subtotal, taxTotal, total, vendorName],
  );

  const highlightTerms = useMemo(
    () =>
      buildReviewHighlightTerms({
        vendorName: vendorName || detail.extractedData?.vendorName || null,
        invoiceNumber: invoiceNumber || detail.extractedData?.invoiceNumber || null,
        issueDate: issueDate || null,
        dueDate: dueDate || null,
        total: total || null,
      }),
    [detail.extractedData?.invoiceNumber, detail.extractedData?.vendorName, dueDate, invoiceNumber, issueDate, total, vendorName],
  );

  const fieldEvidence = useMemo(
    () =>
      buildFieldEvidence(detail.extractedData?.textPreview, {
        vendorName: vendorName || detail.extractedData?.vendorName || null,
        invoiceNumber: invoiceNumber || detail.extractedData?.invoiceNumber || null,
        issueDate: issueDate || null,
        dueDate: dueDate || null,
        total: total || null,
      }),
    [detail.extractedData?.invoiceNumber, detail.extractedData?.textPreview, detail.extractedData?.vendorName, dueDate, invoiceNumber, issueDate, total, vendorName],
  );

  const vendorMemorySummary = useMemo(
    () => buildVendorMemorySummary(detail.vendorMemory),
    [detail.vendorMemory],
  );

  const buildPayload = (markReady: boolean): ReviewDocumentInput => ({
    vendorName,
    invoiceNumber,
    issueDate: issueDate || null,
    dueDate: dueDate || null,
    subtotal: subtotal || null,
    taxTotal: taxTotal || null,
    total: total || null,
    currency: currency || null,
    clientTag: clientTag || null,
    syncDestination:
      (syncDestination || null) as ReviewDocumentInput["syncDestination"],
    markReady,
  });

  const applyVendorMemory = () => {
    if (!detail.vendorMemory) {
      return;
    }

    if (detail.vendorMemory.preferredCurrency) {
      setCurrency(detail.vendorMemory.preferredCurrency);
    }
    if (detail.vendorMemory.preferredClientTag) {
      setClientTag(detail.vendorMemory.preferredClientTag);
    }
    if (detail.vendorMemory.preferredSyncDestination) {
      setSyncDestination(detail.vendorMemory.preferredSyncDestination);
    }
    if (issueDate && detail.vendorMemory.preferredDueDays != null) {
      setDueDate(shiftDateByDays(issueDate, detail.vendorMemory.preferredDueDays));
    }
  };

  return (
    <form
      className="review-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(buildPayload(true));
      }}
    >
      <div className="review-meta">
        <div>
          <span className="meta-label">Status</span>
          <strong>{detail.status}</strong>
        </div>
        <div>
          <span className="meta-label">Confidence</span>
          <strong>{detail.confidence != null ? `${Math.round(detail.confidence)}%` : "Pending"}</strong>
        </div>
        <div>
          <span className="meta-label">Strategy</span>
          <strong>{detail.extractedData?.strategy ?? "Unknown"}</strong>
        </div>
      </div>

      {detail.vendorMemory ? (
        <div className="issue-block vendor-memory-block">
          <div className="memory-header">
            <div>
              <span className="meta-label">Vendor memory</span>
              <strong>Learned from {detail.vendorMemory.sampleSize} prior {detail.vendorMemory.sampleSize === 1 ? "document" : "documents"}</strong>
              <p className="feedback">
                Last seen {new Date(detail.vendorMemory.lastSeenAt).toLocaleString()}
              </p>
            </div>
            <button className="secondary-button" onClick={applyVendorMemory} type="button">
              Apply vendor defaults
            </button>
          </div>

          {vendorMemorySummary.length > 0 ? (
            <div className="memory-summary-grid">
              {vendorMemorySummary.map((item) => (
                <div className="memory-summary-card" key={item.label}>
                  <span className="meta-label">{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          ) : null}

          <div className="memory-example-list">
            {detail.vendorMemory.examples.map((example) => (
              <div className="memory-example-row" key={example.id}>
                <div>
                  <strong>{example.invoiceNumber ?? example.id}</strong>
                  <p className="feedback">
                    {new Date(example.createdAt).toLocaleDateString()}
                    {example.total ? ` | ${example.currency ?? ""} ${example.total}` : ""}
                  </p>
                </div>
                <span>{example.syncDestination ?? example.status}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {detail.needsReviewReason ? <p className="feedback">{detail.needsReviewReason}</p> : null}
      {errorMessage ? <p className="feedback">{errorMessage}</p> : null}

      <div className="review-workspace">
        <SourceViewer
          detail={detail}
          fieldEvidence={fieldEvidence}
          highlightTerms={highlightTerms}
        />

        <div className="review-sidebar">
          {readyIssues.length > 0 ? (
            <div className="issue-block">
              <span className="meta-label">Ready checks</span>
              <ul className="issue-list">
                {readyIssues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {extractedIssues.length > 0 ? (
            <div className="issue-block">
              <span className="meta-label">Extraction flags</span>
              <ul className="issue-list">
                {extractedIssues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {duplicate ? (
            <div className="issue-block">
              <span className="meta-label">Potential duplicate</span>
              <p className="feedback">
                {duplicate.id}
                {duplicate.vendorName ? ` / ${duplicate.vendorName}` : ""}
                {duplicate.invoiceNumber ? ` / ${duplicate.invoiceNumber}` : ""}
              </p>
            </div>
          ) : null}

          <div className="review-grid">
            <label>
              Vendor
              <input value={vendorName} onChange={(event) => setVendorName(event.target.value)} />
            </label>
            <label>
              Invoice number
              <input value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} />
            </label>
            <label>
              Issue date
              <input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
            </label>
            <label>
              Due date
              <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </label>
            <label>
              Subtotal
              <input value={subtotal} onChange={(event) => setSubtotal(event.target.value)} />
            </label>
            <label>
              Tax
              <input value={taxTotal} onChange={(event) => setTaxTotal(event.target.value)} />
            </label>
            <label>
              Total
              <input value={total} onChange={(event) => setTotal(event.target.value)} />
            </label>
            <label>
              Currency
              <input value={currency} onChange={(event) => setCurrency(event.target.value)} />
            </label>
            <label>
              Client tag
              <input value={clientTag} onChange={(event) => setClientTag(event.target.value)} />
            </label>
            <label>
              Sync target
              <select value={syncDestination} onChange={(event) => setSyncDestination(event.target.value)}>
                <option value="CSV">CSV</option>
                <option value="QUICKBOOKS">QuickBooks</option>
                <option value="XERO">Xero</option>
              </select>
            </label>
          </div>

          <div className="review-actions">
            <button
              className="secondary-button"
              disabled={isSubmitting}
              onClick={() => onSubmit(buildPayload(false))}
              type="button"
            >
              {isSubmitting ? "Saving..." : "Save changes"}
            </button>
            <button disabled={isSubmitting || readyIssues.length > 0} type="submit">
              {isSubmitting ? "Saving..." : "Save review and mark ready"}
            </button>
          </div>

          <div className="issue-block timeline-block">
            <span className="meta-label">Timeline</span>
            <div className="timeline-list">
              {detail.auditEvents.length > 0 ? (
                detail.auditEvents.map((event) => (
                  <div className="timeline-row" key={event.id}>
                    <div className="timeline-marker" />
                    <div className="timeline-content">
                      <div className="timeline-heading">
                        <strong>{buildTimelineTitle(event)}</strong>
                        <span>{new Date(event.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="feedback">
                        {buildActorLabel(event)}
                        {buildTimelineDescription(event)
                          ? ` | ${buildTimelineDescription(event)}`
                          : ""}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="feedback">No activity recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
