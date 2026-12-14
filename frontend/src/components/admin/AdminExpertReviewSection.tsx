"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";
import {
  ADMIN_EXPERTS_PAGE_SIZE,
  getAdminExpertCredentials,
  getExpertEvidenceBlob,
  listAdminExperts,
  MAX_REVIEW_REASON_LENGTH,
  reviewExpert,
  type AdminExpertApplicationItem,
  type AdminExpertCredentials,
  type AdminExpertStatus,
} from "@/lib/adminApi";
import { COPY_VI } from "../../../../shared/copy/vi";

function mapListError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return COPY_VI.admin.expertListErrorUnauthorized;
    if (err.status === 403) return COPY_VI.admin.expertListErrorForbidden;
    if (err.status === 422) return COPY_VI.admin.expertListErrorValidation;
    if (err.message) return err.message;
  }
  return COPY_VI.admin.expertListLoadError;
}

function getStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return COPY_VI.admin.expertStatusPending;
    case "approved":
      return COPY_VI.admin.expertStatusApproved;
    case "rejected":
      return COPY_VI.admin.expertStatusRejected;
    case "cancelled":
      return COPY_VI.admin.expertStatusCancelled;
    default:
      return status;
  }
}

export function AdminExpertReviewSection() {
  const [statusFilter, setStatusFilter] = useState<AdminExpertStatus>("pending");
  const [items, setItems] = useState<AdminExpertApplicationItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedExpert, setSelectedExpert] = useState<AdminExpertApplicationItem | null>(null);
  const [reason, setReason] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [evidenceMime, setEvidenceMime] = useState<string>("");
  const [credentials, setCredentials] = useState<AdminExpertCredentials | null>(null);
  const [credentialsLoading, setCredentialsLoading] = useState(false);

  useEffect(() => {
    return () => {
      if (evidenceUrl) {
        URL.revokeObjectURL(evidenceUrl);
      }
    };
  }, [evidenceUrl]);

  const clearEvidence = useCallback(() => {
    setEvidenceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setEvidenceMime("");
  }, []);

  const loadInitial = useCallback(async (st: AdminExpertStatus) => {
    setLoading(true);
    setListError(null);
    try {
      const data = await listAdminExperts(st, 0, ADMIN_EXPERTS_PAGE_SIZE);
      setItems(data);
      setHasMore(data.length >= ADMIN_EXPERTS_PAGE_SIZE);
    } catch (err) {
      setItems([]);
      setHasMore(false);
      setListError(mapListError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedExpert(null);
    setReason("");
    setReviewError(null);
    clearEvidence();
    loadInitial(statusFilter);
  }, [statusFilter, loadInitial, clearEvidence]);

  async function handleLoadMore() {
    setLoadingMore(true);
    setListError(null);
    try {
      const next = await listAdminExperts(statusFilter, items.length, ADMIN_EXPERTS_PAGE_SIZE);
      const seen = new Set(items.map((it) => `${it.expert_id}-${it.created_at ?? ""}`));
      const fresh = next.filter((it) => !seen.has(`${it.expert_id}-${it.created_at ?? ""}`));
      if (fresh.length === 0) {
        setHasMore(false);
      } else {
        setItems((prev) => [...prev, ...fresh]);
        setHasMore(next.length >= ADMIN_EXPERTS_PAGE_SIZE);
      }
    } catch (err) {
      setListError(mapListError(err));
    } finally {
      setLoadingMore(false);
    }
  }

  function handleSelectExpert(item: AdminExpertApplicationItem) {
    setSelectedExpert(item);
    setReason("");
    setReviewError(null);
    setNoticeMsg(null);
    setCredentials(null);
    clearEvidence();
  }

  async function handleLoadCredentials() {
    if (!selectedExpert) return;
    setCredentialsLoading(true);
    try {
      const res = await getAdminExpertCredentials(selectedExpert.expert_id);
      setCredentials(res);
    } catch {
      setReviewError("Không thể tải chi tiết bằng cấp & giấy phép.");
    } finally {
      setCredentialsLoading(false);
    }
  }

  async function handleViewEvidence() {
    if (!selectedExpert) return;
    setReviewError(null);
    clearEvidence();
    setEvidenceLoading(true);
    try {
      const blob = await getExpertEvidenceBlob(selectedExpert.expert_id);
      const objectUrl = URL.createObjectURL(blob);
      setEvidenceUrl(objectUrl);
      setEvidenceMime(blob.type || "application/octet-stream");
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setReviewError(err.message);
      } else {
        setReviewError(COPY_VI.admin.evidenceLoadError);
      }
    } finally {
      setEvidenceLoading(false);
    }
  }

  async function handleReview(decision: "approved" | "rejected") {
    if (!selectedExpert) return;
    setReviewError(null);
    setNoticeMsg(null);

    const trimmedReason = reason.trim();
    if (
      decision === "rejected" &&
      (trimmedReason.length < 1 || trimmedReason.length > MAX_REVIEW_REASON_LENGTH)
    ) {
      setReviewError(COPY_VI.admin.reviewErrorRejectReason);
      return;
    }
    if (trimmedReason.length > MAX_REVIEW_REASON_LENGTH) {
      setReviewError(COPY_VI.admin.reviewErrorRejectReason);
      return;
    }

    setSubmitting(true);
    try {
      await reviewExpert(selectedExpert.expert_id, {
        decision,
        reason: trimmedReason || undefined,
      });
      setNoticeMsg(
        decision === "approved"
          ? COPY_VI.admin.reviewSuccessApproved
          : COPY_VI.admin.reviewSuccessRejected
      );
      setSelectedExpert(null);
      setReason("");
      clearEvidence();
      await loadInitial(statusFilter);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setReviewError(err.message);
      } else {
        setReviewError(COPY_VI.admin.reviewErrorGeneric);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isImage = evidenceMime.startsWith("image/");
  const isPdf = evidenceMime === "application/pdf";

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.expertReviewTitle}</h2>
          <p className="text-xs text-ink-muted">{COPY_VI.admin.expertReviewHint}</p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="admin-experts-status-filter" className="text-xs font-semibold text-ink">
            {COPY_VI.admin.expertListFilterLabel}
          </label>
          <select
            id="admin-experts-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AdminExpertStatus)}
            className="rounded-xl border border-strong bg-surface px-3 py-1.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="pending">{COPY_VI.admin.expertStatusPending}</option>
            <option value="approved">{COPY_VI.admin.expertStatusApproved}</option>
            <option value="rejected">{COPY_VI.admin.expertStatusRejected}</option>
            <option value="cancelled">{COPY_VI.admin.expertStatusCancelled}</option>
          </select>
        </div>
      </div>

      {listError && <Alert variant="warning">{listError}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title={COPY_VI.admin.expertListEmptyTitle}
          description={COPY_VI.admin.expertListEmptyDesc}
        />
      ) : (
        <div className="space-y-3">
          <ul className="space-y-3">
            {items.map((item) => {
              const isSelected = selectedExpert?.expert_id === item.expert_id;
              return (
                <li
                  key={`${item.expert_id}-${item.created_at ?? ""}`}
                  className={`space-y-2 rounded-xl border p-4 text-xs text-ink ${
                    isSelected
                      ? "border-primary bg-surface-muted"
                      : "border-strong bg-surface-muted"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 font-semibold">
                        {getStatusLabel(item.verification_status)}
                      </span>
                      <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-ink-muted">
                        {item.has_evidence
                          ? COPY_VI.admin.expertHasEvidenceYes
                          : COPY_VI.admin.expertHasEvidenceNo}
                      </span>
                    </div>
                    <span className="text-ink-muted">
                      {COPY_VI.admin.expertSubmittedLabel}{" "}
                      {item.submitted_at || item.created_at
                        ? formatDateVi((item.submitted_at || item.created_at) as string)
                        : "—"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <p>
                      <span className="text-ink-muted">{COPY_VI.admin.expertSpecializationLabel} </span>
                      <span className="font-medium">{item.specialization_text || "—"}</span>
                    </p>
                    <p>
                      <span className="text-ink-muted">{COPY_VI.admin.expertEducationLabel} </span>
                      <span className="font-medium">{item.education || "—"}</span>
                    </p>
                    <p>
                      <span className="text-ink-muted">{COPY_VI.admin.expertExperienceLabel} </span>
                      <span className="font-medium">
                        {item.experience_years !== null && item.experience_years !== undefined
                          ? `${item.experience_years} ${COPY_VI.admin.expertExperienceUnit}`
                          : "—"}
                      </span>
                    </p>
                    <p>
                      <span className="text-ink-muted">{COPY_VI.admin.expertWorkplaceLabel} </span>
                      <span className="font-medium">
                        {item.workplace || COPY_VI.admin.expertWorkplaceEmpty}
                      </span>
                    </p>
                  </div>

                  <div className="pt-1">
                    <Button
                      type="button"
                      variant={isSelected ? "primary" : "secondary"}
                      data-testid={`select-expert-${item.expert_id}`}
                      onClick={() => handleSelectExpert(item)}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      {COPY_VI.admin.expertSelectBtn}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {hasMore && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="secondary"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="border border-strong motion-reduce:transition-none"
              >
                {loadingMore ? COPY_VI.admin.loadingMoreBtn : COPY_VI.admin.loadMoreBtn}
              </Button>
            </div>
          )}
        </div>
      )}

      {selectedExpert && (
        <div className="space-y-4 rounded-xl border border-primary bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <h3 className="text-sm font-semibold text-ink">{COPY_VI.admin.expertDetailTitle}</h3>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSelectedExpert(null);
                clearEvidence();
              }}
              className="border border-strong motion-reduce:transition-none"
            >
              {COPY_VI.admin.expertCloseDetailBtn}
            </Button>
          </div>

          {reviewError && <Alert variant="warning">{reviewError}</Alert>}

          <div className="grid grid-cols-1 gap-1.5 text-xs text-ink sm:grid-cols-2">
            <p>
              <span className="text-ink-muted">{COPY_VI.admin.expertSpecializationLabel} </span>
              <span className="font-medium">{selectedExpert.specialization_text || "—"}</span>
            </p>
            <p>
              <span className="text-ink-muted">{COPY_VI.admin.expertEducationLabel} </span>
              <span className="font-medium">{selectedExpert.education || "—"}</span>
            </p>
            <p>
              <span className="text-ink-muted">{COPY_VI.admin.expertExperienceLabel} </span>
              <span className="font-medium">
                {selectedExpert.experience_years !== null && selectedExpert.experience_years !== undefined
                  ? `${selectedExpert.experience_years} ${COPY_VI.admin.expertExperienceUnit}`
                  : "—"}
              </span>
            </p>
            <p>
              <span className="text-ink-muted">{COPY_VI.admin.expertWorkplaceLabel} </span>
              <span className="font-medium">
                {selectedExpert.workplace || COPY_VI.admin.expertWorkplaceEmpty}
              </span>
            </p>
          </div>

          {/* Private Verification Credentials Box (Admin Only) */}
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-primary">
                Hồ sơ bằng cấp &amp; giấy phép đối chiếu (Nội bộ Admin — ẩn công khai)
              </p>
              <Button
                type="button"
                variant="secondary"
                disabled={credentialsLoading}
                onClick={() => void handleLoadCredentials()}
                className="border border-strong text-xs motion-reduce:transition-none"
              >
                {credentialsLoading
                  ? "Đang tải bằng cấp..."
                  : credentials
                    ? "Tải lại bằng cấp đối chiếu"
                    : "Xem chi tiết bằng cấp & giấy phép"}
              </Button>
            </div>
            {credentials ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-ink">
                  <p>
                    <span className="text-ink-muted">Họ tên ứng viên: </span>
                    <span className="font-semibold">{credentials.applicant_name || "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Chức danh: </span>
                    <span className="font-semibold">{credentials.title || "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Số chứng chỉ hành nghề: </span>
                    <span className="font-semibold">{credentials.license_number || "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Cơ quan cấp phép: </span>
                    <span className="font-semibold">{credentials.issuing_authority || "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Tên bằng cấp: </span>
                    <span className="font-semibold">{credentials.degree_name || "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Cơ sở đào tạo: </span>
                    <span className="font-semibold">{credentials.degree_institution || "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Năm cấp bằng: </span>
                    <span className="font-semibold">{credentials.degree_year ?? "—"}</span>
                  </p>
                  <p>
                    <span className="text-ink-muted">Số hiệu văn bằng: </span>
                    <span className="font-semibold">{credentials.degree_number || "—"}</span>
                  </p>
                </div>
                {credentials.degree_evidence_url && (
                  <div className="pt-2 border-t border-border/60 space-y-1.5">
                    <p className="font-semibold text-ink">Ảnh chụp bằng cấp chuyên ngành:</p>
                    <img
                      src={credentials.degree_evidence_url}
                      alt="Ảnh bằng cấp chuyên ngành"
                      className="max-h-64 rounded-lg border border-border object-contain bg-surface"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="text-ink-muted space-y-1">
                <p>
                  Bằng cấp khai báo:{" "}
                  <strong className="text-ink">
                    {selectedExpert.degree_name || selectedExpert.education || "Chưa cập nhật"}
                  </strong>
                  {selectedExpert.degree_institution ? ` — ${selectedExpert.degree_institution}` : ""}
                  {selectedExpert.degree_year ? ` (${selectedExpert.degree_year})` : ""}
                </p>
                <p>Bấm “Xem chi tiết bằng cấp &amp; giấy phép” để đối chiếu số hiệu văn bằng, giấy phép hành nghề và ảnh chụp gốc.</p>
              </div>
            )}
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

          {evidenceUrl && (
            <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-ink">{COPY_VI.admin.evidencePreviewTitle}</h4>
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
                  className="max-h-96 max-w-full h-auto rounded-lg border border-border object-contain"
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
        </div>
      )}
    </Card>
  );
}
