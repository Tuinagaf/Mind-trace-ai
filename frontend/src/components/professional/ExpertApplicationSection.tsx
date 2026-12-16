"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  FileCheck2,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import { Input, Textarea } from "@/components/ui/Input";
import { ApiError } from "@/lib/apiClient";
import {
  cancelExpertApplication,
  EXPERT_FIELD_LIMITS,
  registerExpertApplication,
  uploadDegreeEvidence,
  uploadExpertEvidence,
  validateEvidenceFile,
  type ExpertApplication,
  type ExpertRegisterPayload,
} from "@/lib/expertApplicationApi";
import { cn, formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../shared/copy/vi";

interface ExpertApplicationSectionProps {
  application: ExpertApplication | null;
  isLoading: boolean;
  loadError: string | null;
  onRefresh: () => Promise<void>;
}

const FEE_PRESETS = [
  "300.000 VND/giờ",
  "500.000 VND/giờ",
  "800.000 VND/giờ",
  "1.200.000 VND/giờ",
];

const POPULAR_SPECIALIZATIONS = [
  "CBT (Nhận thức Hành vi)",
  "Lo âu & Căng thẳng",
  "Trầm cảm",
  "Vệ sinh giấc ngủ",
  "Áp lực công việc & Kiệt sức",
  "Gia đình & Hôn nhân",
  "Tâm lý học đường",
  "Chánh niệm (MBSR)",
];

function mapApiErrorMessage(err: unknown, context: "register" | "evidence" | "cancel"): string {
  if (err instanceof ApiError) {
    if (context === "evidence") {
      if (err.status === 413) return COPY_VI.expertApply.evidenceTooLarge;
      if (err.status === 415) return COPY_VI.expertApply.evidenceInvalidType;
    }
    if (err.status === 409) {
      return COPY_VI.expertApply.errorConflict;
    }
    if (err.status === 422) {
      return COPY_VI.expertApply.errorValidation;
    }
    if (err.message) {
      return err.message;
    }
  }
  return COPY_VI.expertApply.errorGeneric;
}

export function ExpertApplicationSection({
  application,
  isLoading,
  loadError,
  onRefresh,
}: ExpertApplicationSectionProps) {
  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [specializations, setSpecializations] = useState<string[]>([]);
  const [specInput, setSpecInput] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [specializationText, setSpecializationText] = useState("");
  const [education, setEducation] = useState("");
  const [experienceYears, setExperienceYears] = useState("0");
  const [workplace, setWorkplace] = useState("");
  const [introduction, setIntroduction] = useState("");
  const [degreeName, setDegreeName] = useState("");
  const [degreeInstitution, setDegreeInstitution] = useState("");
  const [degreeYear, setDegreeYear] = useState("");
  const [degreeNumber, setDegreeNumber] = useState("");
  const [uploadingDegree, setUploadingDegree] = useState(false);
  const [degreeUploadMsg, setDegreeUploadMsg] = useState<string | null>(null);

  const [showReapplyForm, setShowReapplyForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [evidenceSuccess, setEvidenceSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!application) return;
    if (application.status === "cancelled" || application.status === "rejected") {
      setTitle(application.title || "");
      setBio(application.bio || "");
      setHourlyRate(application.hourly_rate || "");
      setSpecializations(Array.isArray(application.specializations) ? application.specializations : []);
      setSpecializationText(application.specialization_text || "");
      setEducation(application.education || "");
      setExperienceYears(
        application.experience_years !== null && application.experience_years !== undefined
          ? String(application.experience_years)
          : "0"
      );
      setWorkplace(application.workplace || "");
      setIntroduction(application.introduction || "");
      setDegreeName(application.degree_name || "");
      setDegreeInstitution(application.degree_institution || "");
      setDegreeYear(application.degree_year ? String(application.degree_year) : "");
      setDegreeNumber(application.degree_number || "");
    }
    if (application.status !== "rejected") {
      setShowReapplyForm(false);
    }
  }, [application]);

  const completedChecklistCount = useMemo(() => {
    let done = 0;
    if (title.trim()) done += 1;
    if (hourlyRate.trim()) done += 1;
    if (licenseNumber.trim()) done += 1;
    if (issuingAuthority.trim()) done += 1;
    if (specializationText.trim()) done += 1;
    if (education.trim()) done += 1;
    if (Number(experienceYears) >= 0 && experienceYears !== "") done += 1;
    if (specializations.length > 0 || specInput.trim()) done += 1;
    if (introduction.trim()) done += 1;
    if (bio.trim()) done += 1;
    return done;
  }, [
    title,
    hourlyRate,
    licenseNumber,
    issuingAuthority,
    specializationText,
    education,
    experienceYears,
    specializations,
    specInput,
    introduction,
    bio,
  ]);

  if (isLoading) {
    return (
      <Card className="p-6">
        <LoadingSkeleton lines={4} />
      </Card>
    );
  }

  if (loadError) {
    return <Alert variant="warning">{loadError}</Alert>;
  }

  const status = application?.status ?? null;

  if (status === "approved") {
    return (
      <Alert variant="info" className="space-y-1">
        <p className="font-semibold">{COPY_VI.expertApply.approvedTitle}</p>
        <p className="text-xs">{COPY_VI.expertApply.approvedDesc}</p>
      </Alert>
    );
  }

  if (status === "suspended") {
    return (
      <Alert variant="warning" className="space-y-1">
        <p className="font-semibold">{COPY_VI.expertApply.suspendedTitle}</p>
        <p className="text-xs">{COPY_VI.expertApply.suspendedDesc}</p>
      </Alert>
    );
  }

  function handleAddSpecialization(value?: string) {
    const trimmed = (value ?? specInput).trim();
    if (!trimmed) return;
    if (trimmed.length > EXPERT_FIELD_LIMITS.specializationItemMax) {
      setFormError(COPY_VI.expertApply.errorValidation);
      return;
    }
    if (specializations.includes(trimmed)) {
      if (!value) setSpecInput("");
      return;
    }
    if (specializations.length >= EXPERT_FIELD_LIMITS.specializationsMax) {
      setFormError(COPY_VI.expertApply.errorValidation);
      return;
    }
    setSpecializations((prev) => [...prev, trimmed]);
    if (!value) setSpecInput("");
    setFormError(null);
  }

  function handleRemoveSpecialization(item: string) {
    setSpecializations((prev) => prev.filter((s) => s !== item));
  }

  async function handleSubmitRegistration(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const pendingSpec = specInput.trim();
    const finalSpecs =
      pendingSpec && !specializations.includes(pendingSpec)
        ? [...specializations, pendingSpec]
        : [...specializations];

    const parsedYears = Number(experienceYears);
    if (
      !title.trim() ||
      !bio.trim() ||
      !hourlyRate.trim() ||
      !licenseNumber.trim() ||
      !issuingAuthority.trim() ||
      !specializationText.trim() ||
      !education.trim() ||
      !introduction.trim() ||
      finalSpecs.length < EXPERT_FIELD_LIMITS.specializationsMin ||
      finalSpecs.length > EXPERT_FIELD_LIMITS.specializationsMax ||
      !Number.isInteger(parsedYears) ||
      parsedYears < EXPERT_FIELD_LIMITS.experienceYearsMin ||
      parsedYears > EXPERT_FIELD_LIMITS.experienceYearsMax
    ) {
      setFormError(COPY_VI.expertApply.errorValidation);
      return;
    }

    const parsedDegYear = degreeYear.trim() ? Number(degreeYear.trim()) : undefined;
    const payload: ExpertRegisterPayload = {
      title: title.trim(),
      bio: bio.trim(),
      hourly_rate: hourlyRate.trim(),
      specializations: finalSpecs,
      license_number: licenseNumber.trim(),
      issuing_authority: issuingAuthority.trim(),
      specialization_text: specializationText.trim(),
      education: education.trim(),
      experience_years: parsedYears,
      workplace: workplace.trim() ? workplace.trim() : null,
      introduction: introduction.trim(),
      degree_name: degreeName.trim() || education.trim(),
      degree_institution: degreeInstitution.trim() || issuingAuthority.trim(),
      degree_year: parsedDegYear && Number.isInteger(parsedDegYear) ? parsedDegYear : null,
      degree_number: degreeNumber.trim() || null,
    };

    setSubmitting(true);
    try {
      await registerExpertApplication(payload);
      setSpecInput("");
      setShowReapplyForm(false);
      setFormSuccess(COPY_VI.expertApply.submitSuccess);
      await onRefresh();
    } catch (err) {
      setFormError(mapApiErrorMessage(err, "register"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadEvidence() {
    setEvidenceError(null);
    setEvidenceSuccess(null);

    if (!selectedFile) {
      setEvidenceError(COPY_VI.expertApply.evidenceMissing);
      return;
    }

    const clientCheck = validateEvidenceFile(selectedFile);
    if (clientCheck === "too_large") {
      setEvidenceError(COPY_VI.expertApply.evidenceTooLarge);
      return;
    }
    if (clientCheck === "invalid_type") {
      setEvidenceError(COPY_VI.expertApply.evidenceInvalidType);
      return;
    }

    setUploading(true);
    try {
      await uploadExpertEvidence(selectedFile);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setEvidenceSuccess(COPY_VI.expertApply.evidenceSuccess);
      await onRefresh();
    } catch (err) {
      setEvidenceError(mapApiErrorMessage(err, "evidence"));
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmCancel() {
    setCancelError(null);
    setCancelling(true);
    try {
      await cancelExpertApplication();
      setShowCancelConfirm(false);
      setFormSuccess(COPY_VI.expertApply.cancelSuccess);
      await onRefresh();
    } catch (err) {
      setCancelError(mapApiErrorMessage(err, "cancel"));
    } finally {
      setCancelling(false);
    }
  }

  if (status === "pending" && application) {
    return (
      <div className="space-y-4">
        {/* Roadmap showing Step 2 Active */}
        <Card className="p-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--sage-soft)] border border-primary/25">
              <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-ink">Bước 1: Hồ sơ chuyên môn</p>
                <p className="text-ink-muted">Đã gửi thành công</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--soft-blue)] border border-[var(--blue-accent)]/35">
              <FileCheck2 className="w-5 h-5 text-[var(--soft-blue-text)] shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-ink">Bước 2: Minh chứng chứng chỉ</p>
                <p className="text-ink-muted">
                  {application.has_evidence ? "Đã tải tệp minh chứng" : "Khuyến nghị bổ sung ngay"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--surface-secondary)] border border-border">
              <UserCheck className="w-5 h-5 text-ink-muted shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-ink">Bước 3: Thẩm định & Kích hoạt</p>
                <p className="text-ink-muted">Đang chờ Quản trị viên duyệt</p>
              </div>
            </div>
          </div>
        </Card>

        <Card className="space-y-4 p-6">
          <Alert variant="info" className="space-y-1">
            <p className="font-semibold">{COPY_VI.expertApply.pendingTitle}</p>
            <p className="text-xs">{COPY_VI.expertApply.pendingDesc}</p>
          </Alert>

          <div className="rounded-2xl border border-border bg-[var(--surface-secondary)] p-4 space-y-2 text-sm text-ink">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-base">{application.title}</p>
              {application.hourly_rate && (
                <span className="px-3 py-1 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-semibold">
                  {application.hourly_rate}
                </span>
              )}
            </div>
            {application.specialization_text && (
              <p className="text-xs text-ink-muted">{application.specialization_text}</p>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted pt-1">
              {application.education && <span>Học vấn: {application.education}</span>}
              {application.workplace && <span>Nơi công tác: {application.workplace}</span>}
              {typeof application.experience_years === "number" && (
                <span>{application.experience_years} năm kinh nghiệm</span>
              )}
            </div>
            {application.submitted_at && (
              <p className="text-xs text-ink-muted">
                {COPY_VI.expertApply.submittedAtLabel} {formatDateVi(application.submitted_at)}
              </p>
            )}
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">{COPY_VI.expertApply.evidenceTitle}</h2>
              <p className="text-xs text-ink-muted">{COPY_VI.expertApply.evidenceHint}</p>
              <p className="text-xs font-medium text-ink">
                {application.has_evidence
                  ? COPY_VI.expertApply.evidenceUploaded
                  : COPY_VI.expertApply.evidenceNotUploaded}
              </p>
            </div>

            {evidenceError && <Alert variant="warning">{evidenceError}</Alert>}
            {evidenceSuccess && <Alert variant="info">{evidenceSuccess}</Alert>}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="expert-evidence-file">
                {COPY_VI.expertApply.evidenceSelectLabel}
              </label>
              <input
                ref={fileInputRef}
                id="expert-evidence-file"
                data-testid="evidence-file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  setEvidenceError(null);
                  setEvidenceSuccess(null);
                  setSelectedFile(e.target.files?.[0] ?? null);
                }}
                className="block w-full text-sm text-ink file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-muted file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink motion-reduce:transition-none"
              />
              <Button
                type="button"
                variant="primary"
                disabled={uploading}
                onClick={handleUploadEvidence}
                className="shrink-0 motion-reduce:transition-none"
              >
                {uploading ? COPY_VI.expertApply.uploadingEvidenceBtn : COPY_VI.expertApply.uploadEvidenceBtn}
              </Button>
            </div>

            {/* Degree evidence image upload (private, visible only to Admin) */}
            <div className="mt-3 rounded-xl border border-border bg-[var(--surface-secondary)] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-ink">Ảnh chụp bằng cấp chuyên ngành (Chỉ Admin xem)</p>
                  <p className="text-[11px] text-ink-muted">
                    Đính kèm ảnh chụp rõ nét bằng cấp chuyên ngành để Quản trị viên đối chiếu nhanh hơn. Không hiển thị công khai.
                  </p>
                </div>
                {application.degree_evidence_url && (
                  <span className="text-[11px] font-bold text-primary">✓ Đã tải ảnh bằng cấp</span>
                )}
              </div>
              {degreeUploadMsg && <Alert variant="info">{degreeUploadMsg}</Alert>}
              <div className="flex flex-wrap items-center gap-3">
                <label className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-primary/40 bg-surface text-primary text-xs font-semibold hover:bg-primary hover:text-[var(--primary-foreground)] cursor-pointer transition-colors">
                  <span>{uploadingDegree ? "Đang tải..." : application.degree_evidence_url ? "Đổi ảnh bằng cấp" : "Tải ảnh chụp bằng cấp"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingDegree}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingDegree(true);
                      setDegreeUploadMsg(null);
                      try {
                        await uploadDegreeEvidence(file);
                        setDegreeUploadMsg("Đã tải lên ảnh bằng cấp chuyên ngành thành công!");
                        await onRefresh();
                      } catch (err) {
                        setEvidenceError(err instanceof ApiError ? err.message : "Không thể tải ảnh bằng cấp.");
                      } finally {
                        setUploadingDegree(false);
                        e.target.value = "";
                      }
                    }}
                    className="sr-only"
                  />
                </label>
                {application.degree_evidence_url && (
                  <img
                    src={application.degree_evidence_url}
                    alt="Minh chứng bằng cấp"
                    className="w-16 h-12 rounded-lg object-cover border border-border"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            {cancelError && <Alert variant="warning">{cancelError}</Alert>}

            {!showCancelConfirm ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowCancelConfirm(true)}
                className="border border-strong motion-reduce:transition-none"
              >
                {COPY_VI.expertApply.cancelBtn}
              </Button>
            ) : (
              <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
                <p className="text-sm text-ink">{COPY_VI.expertApply.cancelConfirmPrompt}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={cancelling}
                    onClick={handleConfirmCancel}
                    className="motion-reduce:transition-none"
                  >
                    {cancelling ? COPY_VI.expertApply.cancellingBtn : COPY_VI.expertApply.cancelConfirmBtn}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={cancelling}
                    onClick={() => setShowCancelConfirm(false)}
                    className="border border-strong motion-reduce:transition-none"
                  >
                    {COPY_VI.expertApply.cancelKeepBtn}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  const shouldShowForm = status === null || status === "cancelled" || (status === "rejected" && showReapplyForm);
  const progressPercent = Math.round((completedChecklistCount / 10) * 100);

  return (
    <div className="space-y-5">
      {formSuccess && <Alert variant="info">{formSuccess}</Alert>}

      {status === "rejected" && application && (
        <Card className="space-y-3 p-6">
          <Alert variant="warning" className="space-y-1">
            <p className="font-semibold">{COPY_VI.expertApply.rejectedTitle}</p>
            <p className="text-xs">
              <span className="font-semibold">{COPY_VI.expertApply.rejectedReasonLabel}</span>{" "}
              {application.review_reason || COPY_VI.expertApply.rejectedNoReason}
            </p>
          </Alert>
          {!showReapplyForm && (
            <Button
              type="button"
              variant="primary"
              onClick={() => setShowReapplyForm(true)}
              className="motion-reduce:transition-none"
            >
              {COPY_VI.expertApply.reapplyBtn}
            </Button>
          )}
        </Card>
      )}

      {status === "cancelled" && (
        <Alert variant="info" className="space-y-1">
          <p className="font-semibold">{COPY_VI.expertApply.cancelledTitle}</p>
          <p className="text-xs">{COPY_VI.expertApply.cancelledDesc}</p>
        </Alert>
      )}

      {shouldShowForm && (
        <div className="space-y-5">
          {/* 3-Step Verification Roadmap */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">Quy trình thẩm định Chuyên gia Mind Trace AI</h2>
                <p className="text-xs text-ink-muted">
                  Hoàn tất hồ sơ chuyên môn chuẩn hóa giúp thân chủ tin tưởng và dễ dàng đặt lịch.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold self-start sm:self-auto">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Hoàn thiện {completedChecklistCount}/10 mục ({progressPercent}%)</span>
              </span>
            </div>

            <div className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[var(--sage-soft)]/70 border border-primary/25">
                <span className="w-6 h-6 rounded-full bg-primary text-[var(--primary-foreground)] text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="text-xs">
                  <p className="font-bold text-ink">Khai báo hồ sơ năng lực</p>
                  <p className="text-ink-muted">Học vấn, chứng chỉ, chuyên môn và mức phí minh bạch.</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[var(--surface-secondary)] border border-border">
                <span className="w-6 h-6 rounded-full bg-surface text-ink-muted border border-border text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="text-xs">
                  <p className="font-bold text-ink">Tải minh chứng chứng chỉ</p>
                  <p className="text-ink-muted">Nộp bản chụp PDF/JPG/PNG ở bước tiếp theo sau khi gửi đơn.</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-[var(--surface-secondary)] border border-border">
                <span className="w-6 h-6 rounded-full bg-surface text-ink-muted border border-border text-xs font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div className="text-xs">
                  <p className="font-bold text-ink">Mở Cổng Chuyên gia 2 Mode</p>
                  <p className="text-ink-muted">Quản lý lịch làm việc, lịch hẹn, nhắn tin &amp; hồ sơ chuyên môn.</p>
                </div>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT: 4-SECTION CREDENTIALING FORM */}
            <Card className="xl:col-span-8 space-y-5 p-6">
              <div className="space-y-1 border-b border-border pb-4">
                <h2 className="text-lg font-bold text-ink">{COPY_VI.expertApply.formTitle}</h2>
                <p className="text-xs text-ink-muted">{COPY_VI.expertApply.sectionSubtitle}</p>
              </div>

              {formError && <Alert variant="warning">{formError}</Alert>}

              <form
                data-testid="expert-apply-form"
                onSubmit={handleSubmitRegistration}
                className="space-y-6"
                noValidate
              >
                {/* SECTION 1: Identity & Fee */}
                <section className="space-y-4 rounded-2xl border border-border bg-[var(--surface-secondary)]/55 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-[var(--sage-soft)] text-primary flex items-center justify-center">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-ink">1. Định danh chuyên môn & Mức phí tham vấn</h3>
                      <p className="text-xs text-ink-muted">Hiển thị nổi bật trên danh bạ và trang hồ sơ cá nhân của bạn.</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Input
                      id="expert-title"
                      label={COPY_VI.expertApply.fieldTitle}
                      placeholder={COPY_VI.expertApply.fieldTitlePlaceholder}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.title}
                      required
                    />
                    <div className="space-y-2">
                      <Input
                        id="expert-hourly-rate"
                        label={COPY_VI.expertApply.fieldHourlyRate}
                        placeholder={COPY_VI.expertApply.fieldHourlyRatePlaceholder}
                        value={hourlyRate}
                        onChange={(e) => setHourlyRate(e.target.value)}
                        maxLength={EXPERT_FIELD_LIMITS.hourly_rate}
                        required
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {FEE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setHourlyRate(preset)}
                            className={cn(
                              "px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors",
                              hourlyRate === preset
                                ? "bg-primary text-[var(--primary-foreground)] border-primary"
                                : "bg-surface border-border text-ink-muted hover:text-ink hover:border-primary/50"
                            )}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                {/* SECTION 2: License & Authority */}
                <section className="space-y-4 rounded-2xl border border-border bg-[var(--surface-secondary)]/55 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-[var(--soft-blue)] text-[var(--soft-blue-text)] flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-ink">2. Chứng chỉ hành nghề & Cơ quan cấp phép</h3>
                      <p className="text-xs text-ink-muted">
                        Số chứng chỉ được mã hóa an toàn cho mục đích thẩm định và không hiển thị công khai.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Input
                      id="expert-license-number"
                      label={COPY_VI.expertApply.fieldLicenseNumber}
                      placeholder={COPY_VI.expertApply.fieldLicenseNumberPlaceholder}
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.license_number}
                      required
                    />
                    <Input
                      id="expert-issuing-authority"
                      label={COPY_VI.expertApply.fieldIssuingAuthority}
                      placeholder={COPY_VI.expertApply.fieldIssuingAuthorityPlaceholder}
                      value={issuingAuthority}
                      onChange={(e) => setIssuingAuthority(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.issuing_authority}
                      required
                    />
                  </div>

                  <div className="pt-2 border-t border-border/60 space-y-3">
                    <p className="text-xs font-bold text-ink">
                      Thông tin bằng cấp chuyên ngành (Bắt buộc để Admin đối chiếu • Ẩn khỏi trang công khai)
                    </p>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <Input
                        id="expert-degree-name"
                        label="Tên bằng cấp chuyên ngành"
                        placeholder="VD: Bằng Thạc sĩ Tâm lý học Lâm sàng"
                        value={degreeName}
                        onChange={(e) => setDegreeName(e.target.value)}
                        maxLength={255}
                      />
                      <Input
                        id="expert-degree-institution"
                        label="Trường / Cơ sở đào tạo cấp bằng"
                        placeholder="VD: ĐH KHXH&NV — ĐHQG TP.HCM"
                        value={degreeInstitution}
                        onChange={(e) => setDegreeInstitution(e.target.value)}
                        maxLength={255}
                      />
                      <Input
                        id="expert-degree-year"
                        type="number"
                        min={1950}
                        max={2035}
                        label="Năm tốt nghiệp / cấp bằng"
                        placeholder="VD: 2020"
                        value={degreeYear}
                        onChange={(e) => setDegreeYear(e.target.value)}
                      />
                      <Input
                        id="expert-degree-number"
                        label="Số hiệu văn bằng (Nội bộ Admin)"
                        placeholder="VD: QH-2020-001234"
                        value={degreeNumber}
                        onChange={(e) => setDegreeNumber(e.target.value)}
                        maxLength={120}
                      />
                    </div>
                  </div>
                </section>

                {/* SECTION 3: Education, Experience & Specializations */}
                <section className="space-y-4 rounded-2xl border border-border bg-[var(--surface-secondary)]/55 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-[var(--sage-soft)] text-primary flex items-center justify-center">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-ink">3. Học vấn, Kinh nghiệm & Lĩnh vực chuyên môn</h3>
                      <p className="text-xs text-ink-muted">
                        Giúp thuật toán ghép nối đề xuất đúng thân chủ có nhu cầu phù hợp với thế mạnh của bạn.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Input
                      id="expert-education"
                      label={COPY_VI.expertApply.fieldEducation}
                      placeholder={COPY_VI.expertApply.fieldEducationPlaceholder}
                      value={education}
                      onChange={(e) => setEducation(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.education}
                      required
                    />
                    <Input
                      id="expert-specialization-text"
                      label={COPY_VI.expertApply.fieldSpecializationText}
                      placeholder={COPY_VI.expertApply.fieldSpecializationTextPlaceholder}
                      value={specializationText}
                      onChange={(e) => setSpecializationText(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.specialization_text}
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Input
                      id="expert-experience-years"
                      type="number"
                      min={EXPERT_FIELD_LIMITS.experienceYearsMin}
                      max={EXPERT_FIELD_LIMITS.experienceYearsMax}
                      step={1}
                      label={COPY_VI.expertApply.fieldExperienceYears}
                      value={experienceYears}
                      onChange={(e) => setExperienceYears(e.target.value)}
                      required
                    />
                    <Input
                      id="expert-workplace"
                      label={COPY_VI.expertApply.fieldWorkplace}
                      placeholder={COPY_VI.expertApply.fieldWorkplacePlaceholder}
                      value={workplace}
                      onChange={(e) => setWorkplace(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.workplace}
                    />
                  </div>

                  <div className="space-y-2.5">
                    <label
                      htmlFor="expert-specializations-input"
                      className="block text-sm font-semibold text-ink"
                    >
                      {COPY_VI.expertApply.fieldSpecializations}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="expert-specializations-input"
                        type="text"
                        value={specInput}
                        onChange={(e) => setSpecInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddSpecialization();
                          }
                        }}
                        maxLength={EXPERT_FIELD_LIMITS.specializationItemMax}
                        placeholder={COPY_VI.expertApply.fieldSpecializationsPlaceholder}
                        className="flex-1 min-w-0 rounded-xl border border-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => handleAddSpecialization()}
                        disabled={specializations.length >= EXPERT_FIELD_LIMITS.specializationsMax}
                        className="shrink-0 border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.expertApply.addSpecializationBtn}
                      </Button>
                    </div>

                    {/* Quick-pick popular specialization chips */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-ink-muted">
                        Chọn nhanh lĩnh vực phổ biến:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {POPULAR_SPECIALIZATIONS.map((chip) => {
                          const selected = specializations.includes(chip);
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                selected
                                  ? handleRemoveSpecialization(chip)
                                  : handleAddSpecialization(chip)
                              }
                              className={cn(
                                "px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors",
                                selected
                                  ? "bg-[var(--sage-soft)] border-primary text-primary font-semibold"
                                  : "bg-surface border-border text-ink-muted hover:text-ink hover:border-primary/50"
                              )}
                            >
                              {selected ? `✓ ${chip}` : `+ ${chip}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <p className="text-xs text-ink-muted">
                      {COPY_VI.expertApply.specializationsCountHint} ({specializations.length}/
                      {EXPERT_FIELD_LIMITS.specializationsMax})
                    </p>

                    {specializations.length > 0 && (
                      <ul className="flex flex-wrap gap-2 pt-1">
                        {specializations.map((spec) => (
                          <li
                            key={spec}
                            className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-[var(--sage-soft)] px-3 py-1 text-xs font-semibold text-primary"
                          >
                            <span>{spec}</span>
                            <button
                              type="button"
                              aria-label={`${COPY_VI.expertApply.removeSpecializationLabel} ${spec}`}
                              onClick={() => handleRemoveSpecialization(spec)}
                              className="text-primary/80 hover:text-primary"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>

                {/* SECTION 4: Introduction & Clinical Bio */}
                <section className="space-y-4 rounded-2xl border border-border bg-[var(--surface-secondary)]/55 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-[var(--soft-blue)] text-[var(--soft-blue-text)] flex items-center justify-center">
                      <Award className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-ink">4. Lời giới thiệu & Tiểu sử chuyên môn</h3>
                      <p className="text-xs text-ink-muted">
                        Chia sẻ phương pháp trị liệu và triết lý đồng hành để tạo sự an tâm cho thân chủ.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Textarea
                      id="expert-introduction"
                      label={COPY_VI.expertApply.fieldIntroduction}
                      placeholder={COPY_VI.expertApply.fieldIntroductionPlaceholder}
                      value={introduction}
                      onChange={(e) => setIntroduction(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.introduction}
                      rows={3}
                      required
                    />
                    <p className="text-right text-[11px] text-ink-muted">
                      {introduction.length}/{EXPERT_FIELD_LIMITS.introduction} ký tự
                    </p>
                  </div>

                  <div className="space-y-1">
                    <Textarea
                      id="expert-bio"
                      label={COPY_VI.expertApply.fieldBio}
                      placeholder={COPY_VI.expertApply.fieldBioPlaceholder}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      maxLength={EXPERT_FIELD_LIMITS.bio}
                      rows={4}
                      required
                    />
                    <p className="text-right text-[11px] text-ink-muted">
                      {bio.length}/{EXPERT_FIELD_LIMITS.bio} ký tự
                    </p>
                  </div>
                </section>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border">
                  <p className="text-xs text-ink-muted">
                    Sau khi gửi đơn, bạn có thể tải ngay bản chụp chứng chỉ (PDF/JPG/PNG ≤ 5 MB) để rút ngắn thời gian duyệt.
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={submitting}
                    className="min-h-[44px] px-6 shrink-0 motion-reduce:transition-none"
                  >
                    {submitting ? COPY_VI.expertApply.submittingBtn : COPY_VI.expertApply.submitBtn}
                  </Button>
                </div>
              </form>
            </Card>

            {/* RIGHT: LIVE LINKEDIN-STYLE PROFILE PREVIEW */}
            <aside className="xl:col-span-4 xl:sticky xl:top-32 space-y-4">
              <Card className="p-0 overflow-hidden border-primary/25">
                <div className="h-20 bg-gradient-to-r from-[var(--primary)] via-[var(--blue-accent)] to-[var(--primary)]/80 relative">
                  <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-black/25 text-white text-[10px] font-bold">
                    Xem trước hồ sơ công khai
                  </span>
                </div>
                <div className="p-5 -mt-8 space-y-3.5">
                  <div className="flex items-end justify-between">
                    <div className="w-16 h-16 rounded-full border-4 border-[var(--card)] bg-[var(--sage-soft)] text-primary flex items-center justify-center font-extrabold text-lg shadow-sm">
                      <BadgeCheck className="w-7 h-7" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[var(--sage-soft)] text-primary text-[11px] font-bold">
                      {hourlyRate.trim() || "Mức phí / giờ"}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-ink leading-snug">
                      {title.trim() || "Chức danh chuyên môn của bạn"}
                    </h3>
                    <p className="text-xs text-ink-muted flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{workplace.trim() || "Nơi công tác / Phòng khám"}</span>
                    </p>
                    <p className="text-xs text-ink-muted flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{education.trim() || "Trình độ học vấn"}</span>
                    </p>
                    <p className="text-xs font-semibold text-primary">
                      {Number(experienceYears) > 0
                        ? `${experienceYears} năm kinh nghiệm`
                        : "Số năm kinh nghiệm"}
                    </p>
                  </div>

                  <p className="text-xs text-ink/85 leading-relaxed line-clamp-4">
                    {introduction.trim() ||
                      bio.trim() ||
                      "Lời giới thiệu và phong cách đồng hành của bạn sẽ hiển thị tại đây khi hồ sơ được phê duyệt."}
                  </p>

                  {specializations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {specializations.slice(0, 5).map((s) => (
                        <span
                          key={s}
                          className="px-2.5 py-0.5 rounded-full bg-[var(--surface-secondary)] border border-border text-[11px] font-medium text-ink"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}

                  {issuingAuthority.trim() && (
                    <div className="pt-3 border-t border-border text-[11px] text-ink-muted flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>Cơ quan cấp: {issuingAuthority.trim()}</span>
                    </div>
                  )}
                </div>
              </Card>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
