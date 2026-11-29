"use client";

import React, { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/apiClient";
import {
  getExpertEvidenceBlob,
  MAX_REVIEW_REASON_LENGTH,
  reviewExpert,
} from "@/lib/adminApi";
import { COPY_VI } from "../../../../shared/copy/vi";

export function AdminExpertReviewSection() {
  const [expertId, setExpertId] = useState("");
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [evidenceMime, setEvidenceMime] = useState<string>("");

  useEffect(() => {
    return () => {
      if (evidenceUrl) {
        URL.revokeObjectURL(evidenceUrl);
      }
    };
  }, [evidenceUrl]);

  function clearEvidence() {
    if (evidenceUrl) {
      URL.revokeObjectURL(evidenceUrl);
    }
    setEvidenceUrl(null);
    setEvidenceMime("");
  }

  async function handleViewEvidence() {
    setErrorMsg(null);
    setNoticeMsg(null);
    const trimmedId = expertId.trim();
    if (!trimmedId) {
      setErrorMsg(COPY_VI.admin.reviewErrorMissingId);
      return;
    }

    clearEvidence();
    setEvidenceLoading(true);
    try {
      const blob = await getExpertEvidenceBlob(trimmedId);
      const objectUrl = URL.createObjectURL(blob);
      setEvidenceUrl(objectUrl);
      setEvidenceMime(blob.type || "application/octet-stream");
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(COPY_VI.admin.evidenceLoadError);
      }
    } finally {
      setEvidenceLoading(false);
    }
  }

  async function handleReview(decision: "approved" | "rejected") {
    setErrorMsg(null);
    setNoticeMsg(null);

    const trimmedId = expertId.trim();
    const trimmedReason = reason.trim();

    if (!trimmedId) {
      setErrorMsg(COPY_VI.admin.reviewErrorMissingId);
      return;
    }
    if (
      decision === "rejected" &&
      (trimmedReason.length < 1 || trimmedReason.length > MAX_REVIEW_REASON_LENGTH)
    ) {
      setErrorMsg(COPY_VI.admin.reviewErrorRejectReason);
      return;
    }
    if (trimmedReason.length > MAX_REVIEW_REASON_LENGTH) {
      setErrorMsg(COPY_VI.admin.reviewErrorRejectReason);
      return;
    }

    setSubmitting(true);
    try {
      await reviewExpert(trimmedId, {
        decision,
        reason: trimmedReason || undefined,
      });
      setNoticeMsg(
        decision === "approved"
          ? COPY_VI.admin.reviewSuccessApproved
          : COPY_VI.admin.reviewSuccessRejected
      );
      setReason("");
      clearEvidence();
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(COPY_VI.admin.reviewErrorGeneric);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isImage = evidenceMime.startsWith("image/");
  const isPdf = evidenceMime === "application/pdf";

  return (
    <Card className="space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.expertReviewTitle}</h2>
        <p className="text-xs text-ink-muted">{COPY_VI.admin.expertReviewHint}</p>
      </div>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      <div className="space-y-3">
        <div className="space-y-1">
          <label htmlFor="admin-expert-id" className="block text-xs font-semibold text-ink">
            {COPY_VI.admin.expertIdFieldLabel}
          </label>
          <input
            id="admin-expert-id"
            type="text"
            value={expertId}
            onChange={(e) => setExpertId(e.target.value)}
            placeholder={COPY_VI.admin.expertIdFieldPlaceholder}
            className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="admin-review-reason" className="block text-xs font-semibold text-ink">
            {COPY_VI.admin.reviewReasonLabel}
          </label>
          <textarea
            id="admin-review-reason"
            rows={3}
            maxLength={MAX_REVIEW_REASON_LENGTH}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={COPY_VI.admin.reviewReasonPlaceholder}
            className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={evidenceLoading}
            onClick={handleViewEvidence}
            className="border border-strong motion-reduce:transition-none"
          >
            {evidenceLoading ? COPY_VI.admin.loadingEvidenceBtn : COPY_VI.admin.viewEvidenceBtn}
          </Button>

          <Button
            type="button"
            variant="primary"
            disabled={submitting}
            onClick={() => handleReview("approved")}
            className="motion-reduce:transition-none"
          >
            {submitting ? COPY_VI.admin.reviewSubmittingBtn : COPY_VI.admin.approveExpertBtn}
          </Button>

          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={() => handleReview("rejected")}
            className="border border-strong motion-reduce:transition-none"
          >
            {COPY_VI.admin.rejectExpertBtn}
          </Button>
        </div>
      </div>

      {evidenceUrl && (
        <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{COPY_VI.admin.evidencePreviewTitle}</h3>
            <Button
              type="button"
              variant="secondary"
              onClick={clearEvidence}
              className="border border-strong motion-reduce:transition-none"
            >
              {COPY_VI.admin.closeEvidenceBtn}
            </Button>
          </div>

          {isImage ? (
            <img
              src={evidenceUrl}
              alt={COPY_VI.admin.evidencePreviewTitle}
              className="max-h-96 rounded-lg border border-border object-contain"
            />
          ) : isPdf ? (
            <iframe
              src={evidenceUrl}
              title={COPY_VI.admin.evidencePreviewTitle}
              className="h-96 w-full rounded-lg border border-border bg-surface"
            />
          ) : null}

          <a
            href={evidenceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-xs font-semibold text-primary underline"
          >
            {COPY_VI.admin.evidenceDownloadLink}
          </a>
        </div>
      )}
    </Card>
  );
}
