"use client";

import React, { useEffect, useRef, useState } from "react";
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
  uploadExpertEvidence,
  validateEvidenceFile,
  type ExpertApplication,
  type ExpertRegisterPayload,
} from "@/lib/expertApplicationApi";
import { COPY_VI } from "../../../../shared/copy/vi";

interface ExpertApplicationSectionProps {
  application: ExpertApplication | null;
  isLoading: boolean;
  loadError: string | null;
  onRefresh: () => Promise<void>;
}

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
    }
    if (application.status !== "rejected") {
      setShowReapplyForm(false);
    }
  }, [application]);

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

  function handleAddSpecialization() {
    const trimmed = specInput.trim();
    if (!trimmed) return;
    if (trimmed.length > EXPERT_FIELD_LIMITS.specializationItemMax) {
      setFormError(COPY_VI.expertApply.errorValidation);
      return;
    }
    if (specializations.length >= EXPERT_FIELD_LIMITS.specializationsMax) {
      setFormError(COPY_VI.expertApply.errorValidation);
      return;
    }
    if (!specializations.includes(trimmed)) {
      setSpecializations((prev) => [...prev, trimmed]);
    }
    setSpecInput("");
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
        <Card className="space-y-4 p-6">
          <Alert variant="info" className="space-y-1">
            <p className="font-semibold">{COPY_VI.expertApply.pendingTitle}</p>
            <p className="text-xs">{COPY_VI.expertApply.pendingDesc}</p>
          </Alert>

          <div className="space-y-1 text-sm text-ink">
            <p className="font-semibold">{application.title}</p>
            {application.specialization_text && (
              <p className="text-ink-muted">{application.specialization_text}</p>
            )}
            {application.submitted_at && (
              <p className="text-xs text-ink-muted">
                {COPY_VI.expertApply.submittedAtLabel} {application.submitted_at}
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

  return (
    <div className="space-y-4">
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
        <Card className="space-y-5 p-6">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-ink">{COPY_VI.expertApply.formTitle}</h2>
            <p className="text-xs text-ink-muted">{COPY_VI.expertApply.sectionSubtitle}</p>
          </div>

          {formError && <Alert variant="warning">{formError}</Alert>}

          <form
            data-testid="expert-apply-form"
            onSubmit={handleSubmitRegistration}
            className="space-y-4"
            noValidate
          >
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
              <Input
                id="expert-hourly-rate"
                label={COPY_VI.expertApply.fieldHourlyRate}
                placeholder={COPY_VI.expertApply.fieldHourlyRatePlaceholder}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                maxLength={EXPERT_FIELD_LIMITS.hourly_rate}
                required
              />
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

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Input
                id="expert-specialization-text"
                label={COPY_VI.expertApply.fieldSpecializationText}
                placeholder={COPY_VI.expertApply.fieldSpecializationTextPlaceholder}
                value={specializationText}
                onChange={(e) => setSpecializationText(e.target.value)}
                maxLength={EXPERT_FIELD_LIMITS.specialization_text}
                required
              />
              <Input
                id="expert-education"
                label={COPY_VI.expertApply.fieldEducation}
                placeholder={COPY_VI.expertApply.fieldEducationPlaceholder}
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                maxLength={EXPERT_FIELD_LIMITS.education}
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

            <div className="space-y-2">
              <label
                htmlFor="expert-specializations-input"
                className="block text-sm font-semibold text-ink"
              >
                {COPY_VI.expertApply.fieldSpecializations}
              </label>
              <div className="flex gap-2">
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
                  className="w-full rounded-xl border border-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleAddSpecialization}
                  disabled={specializations.length >= EXPERT_FIELD_LIMITS.specializationsMax}
                  className="shrink-0 border border-strong motion-reduce:transition-none"
                >
                  {COPY_VI.expertApply.addSpecializationBtn}
                </Button>
              </div>
              <p className="text-xs text-ink-muted">{COPY_VI.expertApply.specializationsCountHint}</p>
              {specializations.length > 0 && (
                <ul className="flex flex-wrap gap-2 pt-1">
                  {specializations.map((spec) => (
                    <li
                      key={spec}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-ink"
                    >
                      <span>{spec}</span>
                      <button
                        type="button"
                        aria-label={`${COPY_VI.expertApply.removeSpecializationLabel} ${spec}`}
                        onClick={() => handleRemoveSpecialization(spec)}
                        className="text-ink-muted hover:text-ink"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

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

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                variant="primary"
                disabled={submitting}
                className="motion-reduce:transition-none"
              >
                {submitting ? COPY_VI.expertApply.submittingBtn : COPY_VI.expertApply.submitBtn}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
