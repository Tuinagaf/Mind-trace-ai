"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, Edit3, Eye, EyeOff, Plus, Sparkles, Video, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  getYoutubeEmbedUrl,
  WELLNESS_CATEGORY_LABELS,
} from "@/components/wellness/ExercisePracticeModal";
import {
  adminCreateWellnessExercise,
  adminDeleteWellnessExercise,
  adminListWellnessExercises,
  adminUpdateWellnessExercise,
  type WellnessActivity,
} from "@/lib/wellnessApi";

const CATEGORY_OPTIONS = Object.entries(WELLNESS_CATEGORY_LABELS);

interface FormState {
  title: string;
  category: string;
  duration_minutes: number;
  energy_required: string;
  intensity: string;
  target_audiences_text: string;
  needs_tags_text: string;
  short_description: string;
  guide_steps_text: string;
  video_url: string;
  is_active: boolean;
}

const EMPTY_FORM: FormState = {
  title: "",
  category: "breathing",
  duration_minutes: 5,
  energy_required: "low",
  intensity: "gentle",
  target_audiences_text: "Mọi đối tượng, Sinh viên, Nhân viên văn phòng",
  needs_tags_text: "calm_mind, daily_rhythm",
  short_description: "",
  guide_steps_text: "",
  video_url: "",
  is_active: true,
};

export function AdminWellnessExercisesSection() {
  const [items, setItems] = useState<WellnessActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const loadExercises = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await adminListWellnessExercises();
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch {
      setErrorMsg("Không thể tải danh sách bài tập Lộ trình chăm sóc.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExercises();
  }, [loadExercises]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrorMsg(null);
    setSuccessMsg(null);
    setFormOpen(true);
  };

  const openEdit = (item: WellnessActivity) => {
    setEditingId(item.id);
    setForm({
      title: item.title || "",
      category: item.category || "breathing",
      duration_minutes: item.duration_minutes || 5,
      energy_required: item.energy_required || item.effort_level || "low",
      intensity: item.intensity || "gentle",
      target_audiences_text: (item.target_audiences || ["Mọi đối tượng"]).join(", "),
      needs_tags_text: (item.needs_tags || ["calm_mind"]).join(", "),
      short_description: item.short_description || item.description_vi || "",
      guide_steps_text: (item.guide_steps || []).join("\n"),
      video_url: item.video_url || "",
      is_active: item.is_active !== false,
    });
    setErrorMsg(null);
    setSuccessMsg(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const payload = {
        title: form.title.trim(),
        category: form.category,
        duration_minutes: Number(form.duration_minutes) || 5,
        energy_required: form.energy_required,
        intensity: form.intensity,
        target_audiences: form.target_audiences_text
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        needs_tags: form.needs_tags_text
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        short_description: form.short_description.trim(),
        guide_steps: form.guide_steps_text
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        video_url: form.video_url.trim() || "",
        is_active: form.is_active,
      };

      if (editingId) {
        await adminUpdateWellnessExercise(editingId, payload);
        setSuccessMsg("Đã cập nhật bài tập và link video hướng dẫn thành công.");
      } else {
        await adminCreateWellnessExercise(payload);
        setSuccessMsg("Đã thêm bài tập mới vào kho Lộ trình chăm sóc.");
      }
      setFormOpen(false);
      await loadExercises();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không thể lưu bài tập. Vui lòng kiểm tra URL YouTube và các trường bắt buộc."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: WellnessActivity) => {
    setErrorMsg(null);
    try {
      if (item.is_active !== false) {
        await adminDeleteWellnessExercise(item.id);
      } else {
        await adminUpdateWellnessExercise(item.id, { is_active: true });
      }
      await loadExercises();
    } catch {
      setErrorMsg("Không thể đổi trạng thái hiển thị bài tập.");
    }
  };

  const previewEmbedUrl = getYoutubeEmbedUrl(form.video_url);
  const filtered = items.filter((it) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      it.title.toLowerCase().includes(q) ||
      (it.short_description || "").toLowerCase().includes(q) ||
      (it.target_audiences || []).some((a) => a.toLowerCase().includes(q))
    );
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            <span>Quản lý Bài tập Lộ trình & Video YouTube ({items.length})</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Thêm mới hoặc chỉnh sửa bài tập chăm sóc, gắn đối tượng phù hợp và nhúng link video YouTube xem trực tiếp trên nền tảng.
          </p>
        </div>
        <Button type="button" variant="primary" onClick={openCreate} className="min-h-[44px] inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4" />
          <span>Thêm bài tập mới</span>
        </Button>
      </div>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {successMsg && <Alert variant="info">{successMsg}</Alert>}

      {formOpen && (
        <Card className="p-6 space-y-4 border-primary/40">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-ink">
              {editingId ? `Chỉnh sửa bài tập (${editingId})` : "Tạo bài tập Lộ trình chăm sóc mới"}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-2 rounded-lg border border-border text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Tên bài tập *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ví dụ: Thở chậm 4-7-8 trước khi đi ngủ"
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Link video YouTube hướng dẫn</label>
                <input
                  type="url"
                  value={form.video_url}
                  onChange={(e) => setForm((f) => ({ ...f, video_url: e.target.value }))}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                />
              </div>
            </div>

            {previewEmbedUrl && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-primary">Xem trước video YouTube nhúng:</p>
                <div className="max-w-md aspect-video overflow-hidden rounded-2xl border border-border">
                  <iframe
                    src={previewEmbedUrl}
                    title="YouTube preview"
                    className="w-full h-full"
                    allowFullScreen
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Danh mục</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                >
                  {CATEGORY_OPTIONS.map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Thời lượng (phút)</label>
                <input
                  type="number"
                  min={2}
                  max={45}
                  value={form.duration_minutes}
                  onChange={(e) => setForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Năng lượng yêu cầu</label>
                <select
                  value={form.energy_required}
                  onChange={(e) => setForm((f) => ({ ...f, energy_required: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                >
                  <option value="low">Thấp (nhẹ nhàng)</option>
                  <option value="medium">Trung bình</option>
                  <option value="high">Cao</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Cường độ</label>
                <select
                  value={form.intensity}
                  onChange={(e) => setForm((f) => ({ ...f, intensity: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                >
                  <option value="ultra_gentle">Rất nhẹ</option>
                  <option value="gentle">Nhẹ nhàng</option>
                  <option value="moderate">Vừa sức</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Đối tượng phù hợp (cách nhau bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={form.target_audiences_text}
                  onChange={(e) => setForm((f) => ({ ...f, target_audiences_text: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Nhãn nhu cầu (calm_mind, sleep_rest, daily_rhythm, emotional_clarity, social_connection)
                </label>
                <input
                  type="text"
                  value={form.needs_tags_text}
                  onChange={(e) => setForm((f) => ({ ...f, needs_tags_text: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Mô tả ngắn *</label>
              <textarea
                rows={2}
                required
                value={form.short_description}
                onChange={(e) => setForm((f) => ({ ...f, short_description: e.target.value }))}
                className="w-full rounded-xl border border-border bg-surface-muted p-3 text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Các bước hướng dẫn chi tiết (mỗi dòng 1 bước)
              </label>
              <textarea
                rows={4}
                value={form.guide_steps_text}
                onChange={(e) => setForm((f) => ({ ...f, guide_steps_text: e.target.value }))}
                placeholder={"Bước 1...\nBước 2...\nBước 3..."}
                className="w-full rounded-xl border border-border bg-surface-muted p-3 text-sm text-ink"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setFormOpen(false)} className="border border-border">
                Hủy
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Tạo bài tập"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Tìm bài tập theo tên, mô tả hoặc đối tượng (Sinh viên, Văn phòng, Mất ngủ...)"
        className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-4 text-sm text-ink"
      />

      {loading ? (
        <Card className="p-6">
          <LoadingSkeleton lines={5} />
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState title="Không tìm thấy bài tập phù hợp" description="Thử đổi từ khóa tìm kiếm hoặc tạo bài tập mới." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <Card key={item.id} className="p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-surface-muted border border-border text-primary">
                    {WELLNESS_CATEGORY_LABELS[item.category] || item.category}
                  </span>
                  <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{item.duration_minutes} phút</span>
                    {item.video_url && (
                      <span className="inline-flex items-center gap-1 text-primary font-semibold ml-1">
                        <Video className="w-3.5 h-3.5" /> YouTube
                      </span>
                    )}
                    {item.is_active === false && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-bold text-accent border border-accent/40">
                        Đang ẩn
                      </span>
                    )}
                  </div>
                </div>
                <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                <p className="text-xs text-ink-muted line-clamp-2">
                  {item.short_description || item.description_vi}
                </p>
                {(item.target_audiences || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(item.target_audiences || []).map((aud) => (
                      <span
                        key={aud}
                        className="rounded-md bg-surface-muted border border-border px-2 py-0.5 text-[11px] text-ink"
                      >
                        {aud}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => openEdit(item)}
                  className="min-h-[38px] px-3 text-xs inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Sửa / Video</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void handleToggleActive(item)}
                  className="min-h-[38px] px-3 text-xs border border-border inline-flex items-center gap-1.5"
                >
                  {item.is_active !== false ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ẩn</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Hiện lại</span>
                    </>
                  )}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
