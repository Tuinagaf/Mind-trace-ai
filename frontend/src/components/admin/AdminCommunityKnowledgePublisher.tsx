"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Hash,
  Image as ImageIcon,
  Plus,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { RichArticleEditor } from "@/components/ui/RichArticleEditor";
import {
  MAX_COMMUNITY_IMAGES_PER_POST,
  validateCommunityImageFile,
  type ApiCommunityPost,
} from "@/components/community/communityUtils";
import { apiClient, ApiError, apiRequest } from "@/lib/apiClient";

function slugifyVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110);
}

export function AdminCommunityKnowledgePublisher({
  onPublished,
}: {
  onPublished?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [syncToRag, setSyncToRag] = useState(true);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successPostId, setSuccessPostId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (imageFiles.length === 0) {
      setPreviewUrls([]);
      return;
    }
    const urls = imageFiles.map((f) => URL.createObjectURL(f));
    setPreviewUrls(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [imageFiles]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    if (selected.length === 0) return;

    const valid: File[] = [];
    for (const file of selected) {
      const err = validateCommunityImageFile(file);
      if (err) {
        setErrorMsg(err);
        return;
      }
      valid.push(file);
    }

    if (imageFiles.length + valid.length > MAX_COMMUNITY_IMAGES_PER_POST) {
      setErrorMsg(`Tối đa ${MAX_COMMUNITY_IMAGES_PER_POST} ảnh cho mỗi bài viết.`);
      const remain = Math.max(0, MAX_COMMUNITY_IMAGES_PER_POST - imageFiles.length);
      if (remain > 0) setImageFiles((prev) => [...prev, ...valid.slice(0, remain)]);
      return;
    }
    setErrorMsg(null);
    setImageFiles((prev) => [...prev, ...valid]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSuccessPostId(null);

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (trimmedTitle.length < 4) {
      setErrorMsg("Tiêu đề bài viết cần ít nhất 4 ký tự.");
      return;
    }
    if (trimmedContent.length < 15) {
      setErrorMsg("Nội dung bài viết cần ít nhất 15 ký tự để đảm bảo chất lượng kiến thức.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiRequest<ApiCommunityPost>("/api/v1/community/posts", {
        method: "POST",
        body: {
          title: trimmedTitle,
          content: trimmedContent,
          topic_code: "knowledge",
          is_anonymous: false,
        },
      });

      if (imageFiles.length > 0 && created?.id) {
        for (const file of imageFiles) {
          const formData = new FormData();
          formData.append("file", file);
          await apiRequest(`/api/v1/community/posts/${created.id}/image`, {
            method: "POST",
            body: formData,
          });
        }
      }

      let ragSynced = false;
      if (syncToRag) {
        const slug = `${slugifyVi(trimmedTitle) || "bai-viet-kien-thuc"}-${Date.now().toString(36).slice(-4)}`;
        try {
          await apiClient.post("/admin/knowledge", {
            slug,
            title: trimmedTitle,
            body: trimmedContent,
          });
          await apiClient.post(`/admin/knowledge/${encodeURIComponent(slug)}/publish`);
          ragSynced = true;
        } catch {
          // Community post succeeded; keep non-blocking notice
        }
      }

      setTitle("");
      setContent("");
      setImageFiles([]);
      setSuccessPostId(created?.id || null);
      setSuccessMsg(
        ragSynced
          ? "Đã đăng bài #Kiến thức lên trang Cộng đồng (tự động duyệt gắn nhãn Quản trị viên) và đồng bộ vào Kho Kiến thức AI."
          : "Đã đăng bài #Kiến thức lên trang Cộng đồng thành công."
      );
      onPublished?.();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Không thể đăng bài #Kiến thức lúc này."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold">
              <Hash className="w-3.5 h-3.5" />
              <span>Kiến thức</span>
            </span>
            <h2 className="text-base font-bold text-ink">
              Đăng bài #Kiến thức lên trang Cộng đồng
            </h2>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Bài đăng của Quản trị viên được xuất bản ngay với nhãn xác thực trên Cộng đồng và hỗ trợ định dạng tiêu đề, danh sách, trích dẫn, cách đoạn chuyên nghiệp.
          </p>
        </div>
        <Link
          href="/community"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border text-xs font-semibold text-ink-muted hover:text-primary hover:border-primary/40 transition-colors shrink-0"
        >
          <span>Xem trang Cộng đồng</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {successMsg && (
        <Alert variant="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </span>
            {successPostId && (
              <Link
                href={`/community/${successPostId}`}
                className="font-bold underline shrink-0"
              >
                Mở bài viết →
              </Link>
            )}
          </div>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="admin-comm-title"
              className="text-xs font-bold uppercase tracking-wider text-ink-muted"
            >
              Tiêu đề bài viết #Kiến thức *
            </label>
            <span className="text-[11px] text-ink-muted">{title.length}/140</span>
          </div>
          <input
            id="admin-comm-title"
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: 5 cách nhận diện kiệt sức tinh thần (Burnout) sớm và phục hồi năng lượng"
            className="w-full min-h-[44px] bg-[var(--surface-secondary)] border border-border rounded-2xl px-4 py-2.5 text-sm font-semibold text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors"
          />
        </div>

        <RichArticleEditor
          id="admin-comm-content"
          label="Nội dung bài viết *"
          value={content}
          onChange={setContent}
          rows={8}
          maxLength={6000}
          required
          placeholder={
            "## 1. Dấu hiệu nhận biết\n\n- Mệt mỏi kéo dài dù đã nghỉ ngơi\n- Giảm tập trung và mất hứng thú\n\n## 2. Bước tự chăm sóc ngay hôm nay\n\n> Hãy bắt đầu bằng 3 phút hít thở chậm trước khi giải quyết công việc."
          }
          hint="Mẹo: Nhấn 'Cách đoạn' hoặc Enter 2 lần để tách đoạn thoáng mắt; dùng 'Xem trước' để kiểm tra bố cục bài viết."
        />

        {/* Multi-image upload */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Ảnh minh họa (tùy chọn, tối đa {MAX_COMMUNITY_IMAGES_PER_POST} ảnh)
            </span>
            <span className="text-[11px] font-semibold text-ink-muted">
              {imageFiles.length}/{MAX_COMMUNITY_IMAGES_PER_POST}
            </span>
          </div>
          {previewUrls.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {previewUrls.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-[var(--surface-secondary)]"
                >
                  <img src={url} alt={`Ảnh ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageFiles((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Xóa ảnh ${idx + 1}`}
                    className="absolute top-2 right-2 p-1 rounded-full bg-black/65 text-white hover:bg-black/85"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {imageFiles.length < MAX_COMMUNITY_IMAGES_PER_POST && (
                <label className="aspect-[4/3] flex flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border hover:border-primary/60 bg-[var(--surface-secondary)]/70 cursor-pointer text-xs font-semibold text-ink-muted hover:text-primary">
                  <Plus className="w-4 h-4" />
                  <span>Thêm ảnh</span>
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageSelect}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          ) : (
            <label className="flex items-center justify-center gap-2 p-3.5 rounded-2xl border border-dashed border-border hover:border-primary/60 bg-[var(--surface-secondary)]/60 cursor-pointer text-xs text-ink-muted hover:text-primary transition-colors">
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>Chọn ảnh minh họa (PNG, JPG, WebP)</span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageSelect}
                className="hidden"
              />
            </label>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-border">
          <label className="inline-flex items-start sm:items-center gap-2.5 text-xs text-ink cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncToRag}
              onChange={(e) => setSyncToRag(e.target.checked)}
              className="h-4 w-4 mt-0.5 sm:mt-0 rounded accent-[var(--primary)] cursor-pointer shrink-0"
            />
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Đồng thời lưu & xuất bản vào Kho Kiến thức AI (RAG)</span>
            </span>
          </label>

          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? "Đang xuất bản..." : "Đăng bài #Kiến thức"}</span>
          </Button>
        </div>
      </form>
    </Card>
  );
}
