"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  BookOpen,
  Plus,
  Search,
  Lock,
  Sparkles,
  Calendar,
  Smile,
  Trash2,
  Edit3,
  CheckCircle,
  Tag,
  AlertCircle,
  UserCheck,
  Server,
  X
} from "lucide-react";
import { MOCK_JOURNAL_ENTRIES } from "@/lib/mockData";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import { COPY_VI } from "../../../../../shared/copy/vi";
import { JournalEntry } from "@/types";
import { formatDateVi } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";

export default function JournalPage() {
  const { user, isAuthenticated, login } = useAuth();
  const [entries, setEntries] = useState<JournalEntry[]>(MOCK_JOURNAL_ENTRIES);
  const [searchTerm, setSearchTerm] = useState("");
  const [isWriting, setIsWriting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [moodTag, setMoodTag] = useState("Thư thái");
  const [moodScore, setMoodScore] = useState(4);
  const [tagInput, setTagInput] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);

  // Attempt to load journals from backend API
  useEffect(() => {
    let isMounted = true;
    async function loadJournals() {
      if (!isAuthenticated) return;
      setIsLoading(true);
      try {
        const { data, meta } = await apiClient.getWithMeta<any[]>("/journals?limit=20");
        if (Array.isArray(data) && data.length > 0 && isMounted) {
          const mapped: JournalEntry[] = data.map((d: any) => ({
            id: d.id,
            title: d.title,
            content: d.content,
            moodScore: d.mood_score,
            moodTag: d.mood_tag,
            tags: d.tags || [],
            isPrivate: d.is_private,
            createdAt: d.created_at,
            updatedAt: d.updated_at,
          }));
          setEntries(mapped);
          setNextCursor(meta?.next_cursor ?? null);
          setIsUsingApi(true);
        }
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.is_crisis_signal) {
            setCrisisMessage(err.message);
            setCrisisOpen(true);
          } else {
            setFeedbackMsg(err.message);
          }
        }
        // Fallback to local data
        if (isMounted) setIsUsingApi(false);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadJournals();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const handleLoadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const { data, meta } = await apiClient.getWithMeta<any[]>(
        `/journals?limit=20&cursor=${encodeURIComponent(nextCursor)}`
      );
      if (Array.isArray(data) && data.length > 0) {
        const mapped: JournalEntry[] = data.map((d: any) => ({
          id: d.id,
          title: d.title,
          content: d.content,
          moodScore: d.mood_score,
          moodTag: d.mood_tag,
          tags: d.tags || [],
          isPrivate: d.is_private,
          createdAt: d.created_at,
          updatedAt: d.updated_at,
        }));
        setEntries((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          return [...prev, ...mapped.filter((item) => !existingIds.has(item.id))];
        });
      }
      setNextCursor(meta?.next_cursor ?? null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else if (err.status === 400 || err.code === "BAD_REQUEST") {
          // Cursor hết hạn hoặc không hợp lệ -> tự tải lại trang đầu, không hiện lỗi kỹ thuật
          try {
            const { data: freshData, meta: freshMeta } = await apiClient.getWithMeta<any[]>("/journals?limit=20");
            if (Array.isArray(freshData)) {
              setEntries(
                freshData.map((d: any) => ({
                  id: d.id,
                  title: d.title,
                  content: d.content,
                  moodScore: d.mood_score,
                  moodTag: d.mood_tag,
                  tags: d.tags || [],
                  isPrivate: d.is_private,
                  createdAt: d.created_at,
                  updatedAt: d.updated_at,
                }))
              );
              setNextCursor(freshMeta?.next_cursor ?? null);
            }
          } catch {
            // ignore
          }
          setFeedbackMsg(COPY_VI.journal.listRefreshed);
          setTimeout(() => setFeedbackMsg(null), 3000);
        } else {
          setFeedbackMsg(err.message);
        }
      }
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleOpenNew = () => {
    setTitle("");
    setContent("");
    setMoodTag("Thư thái");
    setMoodScore(4);
    setTagInput("");
    setIsPrivate(true);
    setEditingId(null);
    setIsWriting(true);
  };

  const handleEdit = (entry: JournalEntry) => {
    setTitle(entry.title);
    setContent(entry.content);
    setMoodTag(entry.moodTag);
    setMoodScore(entry.moodScore);
    setTagInput(entry.tags.join(", "));
    setIsPrivate(entry.isPrivate);
    setEditingId(entry.id);
    setIsWriting(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa bài nhật ký này?")) return;

    try {
      await apiClient.delete(`/journals/${id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setFeedbackMsg(err.message);
        }
      }
    }

    setEntries((prev) => prev.filter((e) => e.id !== id));
    setFeedbackMsg("Đã xóa bài nhật ký.");
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const tagsArray = tagInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title,
      content,
      mood_score: moodScore,
      mood_tag: moodTag,
      tags: tagsArray.length > 0 ? tagsArray : ["Tự sự"],
      is_private: isPrivate,
    };

    let savedRemote = false;

    try {
      if (editingId) {
        await apiClient.patch(`/journals/${editingId}`, payload);
        savedRemote = true;
      } else {
        await apiClient.post("/journals", payload);
        savedRemote = true;
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setFeedbackMsg(err.message);
        }
      }
    }

    if (editingId) {
      setEntries((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                title,
                content,
                moodTag,
                moodScore,
                tags: tagsArray.length > 0 ? tagsArray : ["Tự sự"],
                isPrivate,
                updatedAt: new Date().toISOString(),
              }
            : item
        )
      );
      setFeedbackMsg("Cập nhật bài nhật ký thành công.");
    } else {
      const newEntry: JournalEntry = {
        id: "j_" + Date.now(),
        title,
        content,
        moodTag,
        moodScore,
        tags: tagsArray.length > 0 ? tagsArray : ["Nhật ký"],
        isPrivate,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setEntries([newEntry, ...entries]);
      setFeedbackMsg("Đã lưu bài viết nhật ký mới.");
    }

    setTimeout(() => setFeedbackMsg(null), 3000);
    setIsWriting(false);
  };

  const filteredEntries = entries.filter((e) => {
    const q = searchTerm.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.content.toLowerCase().includes(q) ||
      e.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-[#302848] pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#6457E8] text-xs font-semibold mb-1">
            <BookOpen className="w-4 h-4" />
            <span>KHÔNG GIAN LƯU TRỮ TÂM TƯ RIÊNG TƯ</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#F7F5FF]">Nhật ký Cảm xúc & Suy ngẫm</h1>
          <p className="text-xs text-[#A6A0BF] mt-1">
            Ghi chép chân thực từng chuyển động nội tâm. Mọi dòng viết đều được bảo vệ với mã hóa quyền riêng tư.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
              isUsingApi
                ? "bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30"
                : "bg-[#FFCB24]/10 text-[#FFCB24] border-[#FFCB24]/30"
            }`}
          >
            <Server className="w-3 h-3" />
            <span>{isUsingApi ? "Đã kết nối máy chủ" : "Dữ liệu minh họa (Lưu cục bộ)"}</span>
          </span>

          <button
            type="button"
            onClick={handleOpenNew}
            className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>Viết nhật ký mới</span>
          </button>
        </div>
      </div>

      {/* Auth verification notice for private data */}
      {!isAuthenticated && (
        <div className="p-4 rounded-xl bg-[#211B38]/90 border border-[#6457E8]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-[#FFCB24] flex-shrink-0" />
            <div className="text-xs text-[#A6A0BF]">
              <span className="font-bold text-[#F7F5FF]">Quyền riêng tư nhật ký: </span>
              Bạn đang ở chế độ xem khách. Đăng nhập để đồng bộ và lưu trữ bảo mật lên máy chủ cá nhân.
            </div>
          </div>
          <button
            type="button"
            onClick={() => login("demo@mindtrace.ai")}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#6457E8] text-white hover:bg-[#5244d4] transition-colors whitespace-nowrap"
          >
            Đăng nhập tài khoản Demo
          </button>
        </div>
      )}

      {/* Feedback Message */}
      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs text-[#10B981] flex items-center gap-2 animate-in fade-in">
          <CheckCircle className="w-4 h-4" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Writing Form Modal/Drawer */}
      {isWriting && (
        <div className="astra-card p-6 md:p-8 space-y-4 border-[#6457E8]/50 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pb-3 border-b border-[#302848]">
            <h3 className="text-base font-bold text-[#F7F5FF] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FFCB24]" />
              <span>{editingId ? "Chỉnh sửa bài nhật ký" : "Viết bài nhật ký mới"}</span>
            </h3>
            <button
              type="button"
              onClick={() => setIsWriting(false)}
              className="p-1 text-[#A6A0BF] hover:text-[#F7F5FF]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="text-xs text-[#A6A0BF] font-semibold block mb-1">Tiêu đề bài viết:</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Một chiều tĩnh lặng bên tách trà..."
                className="w-full bg-[#090813] border border-[#302848] rounded-xl px-4 py-2.5 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[#A6A0BF] font-semibold block mb-1">
                  Nhãn cảm xúc chủ đạo:
                </label>
                <select
                  value={moodTag}
                  onChange={(e) => setMoodTag(e.target.value)}
                  className="w-full bg-[#090813] border border-[#302848] rounded-xl px-3 py-2 text-xs text-[#F7F5FF] focus:outline-none focus:border-[#6457E8]"
                >
                  <option value="Thư thái">Thư thái & Bình an</option>
                  <option value="Tích cực">Hân hoan & Tự tin</option>
                  <option value="Bình thường">Cân bằng / Bình thường</option>
                  <option value="Căng thẳng">Căng thẳng / Áp lực</option>
                  <option value="Mệt mỏi">Mệt mỏi & Buồn bã</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-[#A6A0BF] font-semibold block mb-1">
                  Chỉ số năng lượng (1 = Kiệt sức, 5 = Tràn đầy):
                </label>
                <div className="flex items-center gap-2 pt-1">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setMoodScore(score)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        moodScore === score
                          ? "bg-[#6457E8] text-white border-[#6457E8]"
                          : "bg-[#090813] text-[#A6A0BF] border-[#302848] hover:border-[#6457E8]"
                      }`}
                    >
                      {score}★
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs text-[#A6A0BF] font-semibold block mb-1">Nội dung suy nghĩ:</label>
              <textarea
                rows={6}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Hãy viết ra mọi điều mà không cần phán xét đúng sai..."
                className="w-full bg-[#090813] border border-[#302848] rounded-xl p-4 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8] resize-none"
              />
            </div>

            <div>
              <label className="text-xs text-[#A6A0BF] font-semibold block mb-1">
                Gắn thẻ phân loại (cách nhau bởi dấu phẩy):
              </label>
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="Ví dụ: Công việc, Gia đình, Thư giãn"
                className="w-full bg-[#090813] border border-[#302848] rounded-xl px-4 py-2 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8]"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#302848]">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-[#A6A0BF]">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="rounded border-[#302848] bg-[#090813] text-[#6457E8] focus:ring-0"
                />
                <span className="flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-[#FFCB24]" /> Chế độ riêng tư (Chỉ mình tôi xem)
                </span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsWriting(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium border border-[#302848] text-[#A6A0BF] hover:text-[#F7F5FF]"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="gradient-btn-primary px-5 py-2 rounded-xl text-xs font-semibold shadow-md"
                >
                  {editingId ? "Lưu thay đổi" : "Xuất bản bài viết"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#716A8E] absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm kiếm bài nhật ký theo tiêu đề, nội dung hoặc tag..."
            className="w-full bg-[#171329] border border-[#302848] rounded-xl pl-10 pr-4 py-2.5 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8]"
          />
        </div>
        <span className="text-xs text-[#716A8E] whitespace-nowrap">
          {filteredEntries.length} bài viết
        </span>
      </div>

      {/* Journal Entries List or Empty State */}
      {filteredEntries.length === 0 ? (
        <div className="astra-card p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#6457E8]/15 border border-[#6457E8]/30 flex items-center justify-center mx-auto text-[#6457E8]">
            <BookOpen className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#F7F5FF]">Chưa có bài nhật ký nào</h3>
            <p className="text-xs text-[#A6A0BF] max-w-sm mx-auto">
              {searchTerm
                ? "Không tìm thấy bài viết nào khớp với từ khóa tìm kiếm của bạn."
                : "Không gian nhật ký đang trống. Hãy bắt đầu ghi lại những suy nghĩ, cảm xúc và quan sát tâm trí đầu tiên của bạn hôm nay."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenNew}
            className="gradient-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>Bắt đầu viết bài đầu tiên</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredEntries.map((entry) => (
            <div
              key={entry.id}
              className="astra-card p-5 space-y-3 flex flex-col justify-between hover:border-[#6457E8]/50 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="text-[#FFCB24] font-semibold">{entry.moodScore}★</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#6457E8]/20 text-[#6457E8] font-medium border border-[#6457E8]/30">
                      {entry.moodTag}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#716A8E]">
                    <Calendar className="w-3 h-3" />
                    <span>{formatDateVi(entry.createdAt)}</span>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-[#F7F5FF] leading-snug line-clamp-1">
                  {entry.title}
                </h3>
                <p className="text-xs text-[#A6A0BF] line-clamp-3 leading-relaxed">
                  {entry.content}
                </p>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#302848]/60">
                <div className="flex flex-wrap items-center gap-1.5">
                  {entry.tags.map((t, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] px-2 py-0.5 rounded bg-[#211B38] text-[#716A8E] border border-[#302848]"
                    >
                      #{t}
                    </span>
                  ))}
                  {entry.isPrivate && (
                    <span className="text-[10px] text-[#716A8E] flex items-center gap-1 ml-auto">
                      <Lock className="w-3 h-3 text-[#FFCB24]" /> Riêng tư
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleEdit(entry)}
                    className="p-1.5 rounded-lg text-[#A6A0BF] hover:text-[#F7F5FF] hover:bg-[#211B38] transition-colors"
                    title="Chỉnh sửa"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="p-1.5 rounded-lg text-[#FF4D8D]/70 hover:text-[#FF4D8D] hover:bg-[#FF4D8D]/15 transition-colors"
                    title="Xóa bài"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {isUsingApi && nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#211B38] border border-[#302848] text-[#F7F5FF] hover:border-[#6457E8] disabled:opacity-50 transition-colors"
          >
            {isLoadingMore ? "Đang tải thêm..." : "Tải thêm"}
          </button>
        </div>
      )}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}
