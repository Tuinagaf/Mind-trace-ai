"use client";

import React, { useEffect, useState } from "react";
import { Save, CalendarOff, UserCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";

export default function ProfessionalProfileEditPage() {
  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [experienceYears, setExperienceYears] = useState(1);
  const [daysOffText, setDaysOffText] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.allSettled([
      apiClient.get<{ title?: string; bio?: string; hourly_rate?: string; experience_years?: number }>(
        "/api/v1/professionals/me/profile"
      ),
      apiClient.get<Array<{ day_off: string; reason?: string | null }>>("/api/v1/professionals/me/days-off"),
    ]).then(([p, d]) => {
      if (p.status === "fulfilled" && p.value) {
        setTitle(p.value.title || "");
        setBio(p.value.bio || "");
        setHourlyRate(p.value.hourly_rate || "");
        setExperienceYears(Number(p.value.experience_years || 1));
      }
      if (d.status === "fulfilled" && Array.isArray(d.value)) {
        setDaysOffText(d.value.map((x) => x.day_off).join(", "));
        if (d.value[0]?.reason) setReason(d.value[0].reason);
      }
    });
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.put("/api/v1/professionals/me/profile", {
        title,
        bio,
        hourly_rate: hourlyRate,
        experience_years: experienceYears,
      });
      setNotice("Đã cập nhật hồ sơ chuyên môn thành công!");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể cập nhật hồ sơ.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDaysOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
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
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <BrandLogo size="sm" showGlow />
        <div>
          <h1 className="text-2xl font-bold text-ink">Hồ sơ chuyên môn & Ngày nghỉ</h1>
          <p className="text-sm text-ink-muted">Cập nhật thông tin hiển thị công khai và lịch ngày nghỉ.</p>
        </div>
      </header>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-bold text-ink flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-primary" /> Thông tin chuyên gia
        </h2>
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">Chức danh:</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">Phí tham vấn / giờ:</label>
              <input
                type="text"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-ink-muted block mb-1">Số năm kinh nghiệm:</label>
            <input
              type="number"
              min={0}
              max={60}
              value={experienceYears}
              onChange={(e) => setExperienceYears(Number(e.target.value))}
              className="w-40 min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-ink-muted block mb-1">Giới thiệu chuyên môn:</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full bg-surface-muted border border-border rounded-xl p-3 text-xs text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> Lưu hồ sơ chuyên môn
          </button>
        </form>
      </Card>

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-bold text-ink flex items-center gap-2">
          <CalendarOff className="w-4 h-4 text-primary" /> Ngày nghỉ cố định (YYYY-MM-DD)
        </h2>
        <form onSubmit={handleSaveDaysOff} className="space-y-4">
          <input
            type="text"
            value={daysOffText}
            onChange={(e) => setDaysOffText(e.target.value)}
            placeholder="VD: 2026-12-25, 2026-12-26"
            className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
          />
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Lý do nghỉ (không bắt buộc)"
            className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
          />
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 rounded-xl bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white text-xs font-semibold"
          >
            Lưu ngày nghỉ
          </button>
        </form>
      </Card>
    </div>
  );
}
