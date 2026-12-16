"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  CalendarOff,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Languages,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { RichArticleEditor } from "@/components/ui/RichArticleEditor";
import { BankAccountSettingsCard } from "@/components/profile/BankAccountSettingsCard";
import { uploadDegreeEvidence } from "@/lib/expertApplicationApi";
import { apiClient, ApiError } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";

interface ProProfileChangeRequest {
  id: string;
  status: "pending" | "approved" | "rejected" | string;
  proposed_data: Record<string, unknown>;
  previous_data: Record<string, unknown>;
  admin_note: string | null;
  reviewed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface ProProfileResponse {
  id: string;
  full_name?: string;
  title?: string;
  bio?: string;
  introduction?: string;
  hourly_rate?: string;
  specializations?: string[];
  specialization_text?: string;
  education?: string;
  experience_years?: number;
  workplace?: string;
  languages?: string;
  approach?: string;
  target_clients?: string;
  degree_name?: string;
  degree_institution?: string;
  degree_year?: number | null;
  degree_number?: string;
  degree_evidence_url?: string;
  is_verified?: boolean;
  pending_change_request?: ProProfileChangeRequest | null;
  latest_change_request?: ProProfileChangeRequest | null;
}

const SUGGESTED_SPECS = [
  "CBT (Nhận thức hành vi)",
  "Lo âu & Căng thẳng",
  "Vệ sinh giấc ngủ",
  "Trầm cảm nhẹ & Kiệt sức",
  "Tâm lý học đường",
  "Quan hệ & Gia đình",
  "Chánh niệm (MBCT)",
  "Tâm lý vị thành niên",
];

export default function ProfessionalProfileEditPage() {
  const [proId, setProId] = useState<string>("");
  const [fullName, setFullName] = useState<string>("");
  const [isVerified, setIsVerified] = useState(false);

  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [introduction, setIntroduction] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [experienceYears, setExperienceYears] = useState(1);
  const [education, setEducation] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [specializationText, setSpecializationText] = useState("");
  const [specializations, setSpecializations] = useState<string[]>([]);
  const [specInput, setSpecInput] = useState("");
  const [languages, setLanguages] = useState("");
  const [approach, setApproach] = useState("");
  const [targetClients, setTargetClients] = useState("");
  const [degreeName, setDegreeName] = useState("");
  const [degreeInstitution, setDegreeInstitution] = useState("");
  const [degreeYear, setDegreeYear] = useState("");
  const [degreeNumber, setDegreeNumber] = useState("");
  const [degreeEvidenceUrl, setDegreeEvidenceUrl] = useState("");
  const [uploadingDegree, setUploadingDegree] = useState(false);

  const [pendingReq, setPendingReq] = useState<ProProfileChangeRequest | null>(null);
  const [latestReq, setLatestReq] = useState<ProProfileChangeRequest | null>(null);

  const [daysOffText, setDaysOffText] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingDaysOff, setSavingDaysOff] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applySnapshotToForm = (src: Record<string, unknown>) => {
    setTitle(String(src.title || ""));
    setBio(String(src.bio || ""));
    setIntroduction(String(src.introduction || ""));
    setHourlyRate(String(src.hourly_rate || ""));
    setExperienceYears(Number(src.experience_years ?? 1));
    setEducation(String(src.education || ""));
    setWorkplace(String(src.workplace || ""));
    setSpecializationText(String(src.specialization_text || ""));
    setSpecializations(
      Array.isArray(src.specializations)
        ? src.specializations.map((s) => String(s)).filter(Boolean)
        : []
    );
    setLanguages(String(src.languages || ""));
    setApproach(String(src.approach || ""));
    setTargetClients(String(src.target_clients || ""));
    setDegreeName(String(src.degree_name || ""));
    setDegreeInstitution(String(src.degree_institution || ""));
    setDegreeYear(src.degree_year ? String(src.degree_year) : "");
    setDegreeNumber(String(src.degree_number || ""));
    setDegreeEvidenceUrl(String(src.degree_evidence_url || ""));
  };

  const loadData = useCallback(async () => {
    const [p, d] = await Promise.allSettled([
      apiClient.get<ProProfileResponse>("/api/v1/professionals/me/profile"),
      apiClient.get<Array<{ day_off: string; reason?: string | null }>>(
        "/api/v1/professionals/me/days-off"
      ),
    ]);
    if (p.status === "fulfilled" && p.value) {
      const data = p.value;
      setProId(data.id || "");
      setFullName(data.full_name || "");
      setIsVerified(Boolean(data.is_verified));
      setPendingReq(data.pending_change_request || null);
      setLatestReq(data.latest_change_request || null);

      // Prefill with pending proposed data if any so expert can continue editing seamlessly
      const initialSource =
        data.pending_change_request?.proposed_data &&
        Object.keys(data.pending_change_request.proposed_data).length > 0
          ? data.pending_change_request.proposed_data
          : (data as unknown as Record<string, unknown>);
      applySnapshotToForm(initialSource);
    }
    if (d.status === "fulfilled" && Array.isArray(d.value)) {
      setDaysOffText(d.value.map((x) => x.day_off).join(", "));
      if (d.value[0]?.reason) setReason(d.value[0].reason);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const addSpec = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (specializations.length >= 12) return;
    if (specializations.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return;
    setSpecializations((prev) => [...prev, trimmed]);
    setSpecInput("");
  };

  const removeSpec = (spec: string) => {
    setSpecializations((prev) => prev.filter((s) => s !== spec));
  };

  const handleUploadDegreeEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || uploadingDegree) return;
    setUploadingDegree(true);
    setError(null);
    setNotice(null);
    try {
      const res = await uploadDegreeEvidence(file);
      if (res?.degree_evidence_url) {
        setDegreeEvidenceUrl(res.degree_evidence_url);
        setNotice("Đã tải ảnh bằng cấp chuyên ngành lên! Bấm 'Gửi yêu cầu cập nhật' để gửi Quản trị viên đối chiếu.");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tải ảnh bằng cấp (hỗ trợ JPG/PNG/WEBP ≤ 8MB).");
    } finally {
      setUploadingDegree(false);
      e.target.value = "";
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const parsedDegYear = degreeYear.trim() ? Number(degreeYear.trim()) : undefined;
      const res = await apiClient.put<{
        approval_status?: string;
        change_request?: ProProfileChangeRequest;
      }>("/api/v1/professionals/me/profile", {
        title: title.trim(),
        bio: bio.trim(),
        introduction: introduction.trim(),
        hourly_rate: hourlyRate.trim(),
        experience_years: Number(experienceYears) || 0,
        education: education.trim(),
        workplace: workplace.trim(),
        specialization_text: specializationText.trim(),
        specializations,
        languages: languages.trim(),
        approach: approach.trim(),
        target_clients: targetClients.trim(),
        degree_name: degreeName.trim() || undefined,
        degree_institution: degreeInstitution.trim() || undefined,
        degree_year: parsedDegYear && !Number.isNaN(parsedDegYear) ? parsedDegYear : undefined,
        degree_number: degreeNumber.trim() || undefined,
        degree_evidence_url: degreeEvidenceUrl.trim() || undefined,
      });
      if (res?.change_request) {
        setPendingReq(res.change_request);
        setLatestReq(res.change_request);
      }
      setNotice(
        "Đã gửi yêu cầu cập nhật hồ sơ tới Quản trị viên! Trang cá nhân công khai của bạn sẽ được cập nhật ngay sau khi Quản trị viên phê duyệt."
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể gửi yêu cầu cập nhật hồ sơ.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDaysOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDaysOff(true);
    setError(null);
    setNotice(null);
    try {
      const list = daysOffText
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await apiClient.put("/api/v1/professionals/me/days-off", {
        days_off: list,
        reason: reason.trim() || undefined,
      });
      setNotice("Đã lưu danh sách ngày nghỉ cố định.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể lưu ngày nghỉ.");
    } finally {
      setSavingDaysOff(false);
    }
  };

  const inputClass =
    "w-full min-h-[44px] bg-[var(--surface-secondary)] border border-border rounded-xl px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors";

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16 min-w-0">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="sm" showGlow />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-ink break-words">
              Hồ sơ chuyên môn & Ngày nghỉ
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted">
              Bổ sung chi tiết học vấn, kinh nghiệm, phương pháp trị liệu cho trang chuyên gia. Mọi chỉnh sửa sẽ qua Quản trị viên duyệt trước khi hiển thị công khai.
            </p>
          </div>
        </div>

        {proId && isVerified && (
          <Link
            href={`/experts/${proId}`}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-primary/40 bg-[var(--sage-soft)] text-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity shrink-0"
          >
            <span>Xem trang công khai</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
      </header>

      {/* Approval Status Banners */}
      {pendingReq && (
        <Alert variant="info">
          <div className="space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Đang có yêu cầu chỉnh sửa hồ sơ chờ Quản trị viên duyệt</span>
            </p>
            <p className="text-xs opacity-90">
              Trang công khai của bạn hiện vẫn giữ bản đã duyệt gần nhất. Biểu mẫu bên dưới đang hiển thị bản đề xuất bạn đã gửi ({pendingReq.updated_at ? formatDateVi(pendingReq.updated_at) : "vừa xong"}) — bạn có thể chỉnh thêm và gửi cập nhật lại nếu muốn.
            </p>
          </div>
        </Alert>
      )}

      {!pendingReq && latestReq?.status === "rejected" && (
        <Alert variant="warning">
          <div className="space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Yêu cầu chỉnh sửa hồ sơ gần nhất chưa được phê duyệt</span>
            </p>
            {latestReq.admin_note && (
              <p className="text-xs">
                <strong>Lý do từ Quản trị viên:</strong> {latestReq.admin_note}
              </p>
            )}
          </div>
        </Alert>
      )}

      {!pendingReq && latestReq?.status === "approved" && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-2xl bg-[var(--sage-soft)] border border-primary/25 text-xs text-primary font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Hồ sơ gần nhất đã được Quản trị viên phê duyệt và cập nhật công khai
            {latestReq.reviewed_at ? ` vào ${formatDateVi(latestReq.reviewed_at)}` : ""}.
          </span>
        </div>
      )}

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {/* Detailed Profile Form */}
      <Card className="p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-primary shrink-0" />
            <span>Thông tin hồ sơ chuyên gia chi tiết{fullName ? ` — ${fullName}` : ""}</span>
          </h2>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--surface-secondary)] text-ink-muted border border-border">
            Cần Admin duyệt khi thay đổi
          </span>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-5">
          {/* Basic Identity & Rate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                Chức danh chuyên môn *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: ThS. Tâm lý lâm sàng"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                Phí tham vấn / giờ *
              </label>
              <input
                type="text"
                required
                maxLength={64}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                placeholder="VD: 500.000 VND"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                Số năm kinh nghiệm
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={experienceYears}
                onChange={(e) => setExperienceYears(Number(e.target.value))}
                className={inputClass}
              />
            </div>
          </div>

          {/* Education & Workplace */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-primary" />
                <span>Học vấn & Bằng cấp</span>
              </label>
              <input
                type="text"
                maxLength={255}
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                placeholder="VD: Thạc sĩ Tâm lý học lâm sàng - ĐH KHXH&NV"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-primary" />
                <span>Nơi công tác / Phòng tham vấn</span>
              </label>
              <input
                type="text"
                maxLength={255}
                value={workplace}
                onChange={(e) => setWorkplace(e.target.value)}
                placeholder="VD: Trung tâm Tham vấn Tâm lý Mind Care TP.HCM"
                className={inputClass}
              />
            </div>
          </div>

          {/* Approach, Target Clients, Languages */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Phương pháp tiếp cận</span>
              </label>
              <input
                type="text"
                maxLength={255}
                value={approach}
                onChange={(e) => setApproach(e.target.value)}
                placeholder="VD: CBT, Chánh niệm MBCT, ACT"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-primary" />
                <span>Đối tượng đồng hành</span>
              </label>
              <input
                type="text"
                maxLength={255}
                value={targetClients}
                onChange={(e) => setTargetClients(e.target.value)}
                placeholder="VD: Sinh viên, Người đi làm, Thanh thiếu niên"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-primary" />
                <span>Ngôn ngữ tham vấn</span>
              </label>
              <input
                type="text"
                maxLength={255}
                value={languages}
                onChange={(e) => setLanguages(e.target.value)}
                placeholder="VD: Tiếng Việt, Tiếng Anh"
                className={inputClass}
              />
            </div>
          </div>

          {/* Specializations Tag Manager */}
          <div className="space-y-2.5 p-4 rounded-2xl bg-[var(--surface-secondary)]/60 border border-border">
            <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
              Thẻ lĩnh vực chuyên môn ({specializations.length}/12)
            </label>
            <div className="flex flex-wrap gap-2">
              {specializations.map((spec) => (
                <span
                  key={spec}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-semibold border border-primary/25"
                >
                  <span>{spec}</span>
                  <button
                    type="button"
                    onClick={() => removeSpec(spec)}
                    aria-label={`Xóa ${spec}`}
                    className="hover:opacity-75"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={specInput}
                onChange={(e) => setSpecInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSpec(specInput);
                  }
                }}
                placeholder="Nhập lĩnh vực chuyên môn rồi nhấn Thêm..."
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => addSpec(specInput)}
                className="min-h-[44px] px-4 rounded-xl border border-primary text-primary hover:bg-primary hover:text-[var(--primary-foreground)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm thẻ</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-ink-muted mr-1">Gợi ý nhanh:</span>
              {SUGGESTED_SPECS.filter((s) => !specializations.includes(s)).map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => addSpec(sug)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--card)] border border-border text-ink-muted hover:text-primary hover:border-primary/40 transition-colors"
                >
                  + {sug}
                </button>
              ))}
            </div>
          </div>

          {/* Specialization Text & Short Bio */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
              Mô tả thế mạnh chuyên sâu (1 dòng tóm tắt)
            </label>
            <input
              type="text"
              maxLength={255}
              value={specializationText}
              onChange={(e) => setSpecializationText(e.target.value)}
              placeholder="VD: Đồng hành vượt qua lo âu xã hội, rối loạn giấc ngủ và kiệt sức nghề nghiệp bằng CBT."
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
              Tiểu sử tóm tắt (hiển thị trên danh bạ tìm kiếm chuyên gia)
            </label>
            <textarea
              rows={3}
              maxLength={2000}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Giới thiệu ngắn gọn về kinh nghiệm và giá trị đồng hành của bạn..."
              className="w-full bg-[var(--surface-secondary)] border border-border rounded-2xl p-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors leading-relaxed"
            />
          </div>

          {/* Detailed Introduction using RichArticleEditor */}
          <RichArticleEditor
            id="pro-introduction"
            label="Giới thiệu chi tiết & Phong cách đồng hành (hiển thị trên trang cá nhân chuyên gia)"
            value={introduction}
            onChange={setIntroduction}
            rows={7}
            maxLength={6000}
            placeholder={
              "## Triết lý đồng hành\n\nMỗi buổi tham vấn là một không gian an toàn, không phán xét...\n\n## Quá trình đào tạo & kinh nghiệm\n\n- Hơn 6 năm thực hành CBT cá nhân\n- Chuyên sâu về quản trị căng thẳng và giấc ngủ"
            }
            hint="Hỗ trợ xuống dòng cách đoạn, tiêu đề mục, in đậm, danh sách và xem trước trực tiếp."
          />

          {/* Private Verification Credentials (Hidden from Public Profile) */}
          <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Lock className="w-4 h-4 text-primary shrink-0" />
                  <span>Bằng cấp chuyên ngành &amp; Minh chứng đối chiếu (Nội bộ Admin)</span>
                </h3>
                <p className="text-xs text-ink-muted">
                  Bắt buộc cung cấp rõ thông tin bằng cấp để Quản trị viên xác minh. Thông tin bằng cấp &amp; ảnh chụp minh chứng tuyệt đối <strong>không hiển thị công khai</strong> trên trang cá nhân chuyên gia.
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-surface border border-border text-ink-muted">
                Ẩn công khai
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted block">Tên bằng cấp chuyên ngành</label>
                <input
                  type="text"
                  maxLength={255}
                  value={degreeName}
                  onChange={(e) => setDegreeName(e.target.value)}
                  placeholder="VD: Bằng Thạc sĩ Tâm lý học Lâm sàng"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted block">Trường / Cơ sở đào tạo cấp bằng</label>
                <input
                  type="text"
                  maxLength={255}
                  value={degreeInstitution}
                  onChange={(e) => setDegreeInstitution(e.target.value)}
                  placeholder="VD: ĐH KHXH&NV — ĐHQG TP.HCM"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted block">Năm tốt nghiệp / cấp bằng</label>
                <input
                  type="number"
                  min={1950}
                  max={2035}
                  value={degreeYear}
                  onChange={(e) => setDegreeYear(e.target.value)}
                  placeholder="VD: 2020"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted block">Số hiệu văn bằng (Nội bộ)</label>
                <input
                  type="text"
                  maxLength={120}
                  value={degreeNumber}
                  onChange={(e) => setDegreeNumber(e.target.value)}
                  placeholder="VD: QH-2020-001234"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-primary/40 bg-surface text-primary text-xs font-semibold hover:bg-primary hover:text-[var(--primary-foreground)] cursor-pointer transition-colors">
                <Upload className="w-4 h-4" />
                <span>{uploadingDegree ? "Đang tải ảnh bằng cấp..." : degreeEvidenceUrl ? "Thay ảnh chụp bằng cấp" : "Tải ảnh chụp bằng cấp"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadDegreeEvidence}
                  disabled={uploadingDegree}
                  className="sr-only"
                />
              </label>
              {degreeEvidenceUrl && (
                <div className="flex items-center gap-3">
                  <img
                    src={degreeEvidenceUrl}
                    alt="Minh chứng bằng cấp"
                    className="w-16 h-12 rounded-lg object-cover border border-border"
                  />
                  <span className="text-xs font-semibold text-primary">Đã đính kèm ảnh minh chứng</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-border">
            <p className="text-xs text-ink-muted">
              Sau khi gửi, Quản trị viên sẽ kiểm duyệt nội dung trước khi hiển thị công khai trên trang cá nhân của bạn.
            </p>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] w-full sm:w-auto px-4 sm:px-5 py-2.5 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 text-center hover:opacity-95 disabled:opacity-60 transition-opacity"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>
                {saving ? "Đang gửi duyệt..." : "Gửi yêu cầu cập nhật (Chờ Admin duyệt)"}
              </span>
            </button>
          </div>
        </form>
      </Card>

      {/* Expert Payout Bank Account & QR Settings */}
      <BankAccountSettingsCard mode="professional" />

      {/* Days Off Card */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <CalendarOff className="w-4 h-4 text-primary shrink-0" />
            <span>Ngày nghỉ cố định (YYYY-MM-DD)</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Cập nhật ngày nghỉ có hiệu lực ngay lập tức mà không cần chờ duyệt.
          </p>
        </div>
        <form onSubmit={handleSaveDaysOff} className="space-y-3">
          <input
            type="text"
            value={daysOffText}
            onChange={(e) => setDaysOffText(e.target.value)}
            placeholder="VD: 2026-12-25, 2026-12-26"
            className={inputClass}
          />
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Lý do nghỉ (không bắt buộc)"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={savingDaysOff}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--surface-secondary)] text-primary border border-primary hover:bg-primary hover:text-[var(--primary-foreground)] text-xs font-semibold transition-colors"
          >
            {savingDaysOff ? "Đang lưu..." : "Lưu ngày nghỉ"}
          </button>
        </form>
      </Card>
    </div>
  );
}
