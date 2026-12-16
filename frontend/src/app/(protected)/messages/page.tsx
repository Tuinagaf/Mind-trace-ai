"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  MessageSquare,
  Search,
  UserPlus,
  Check,
  X,
  Send,
  Users,
  ShieldCheck,
  Sparkles,
  UserMinus,
  RefreshCw,
  Bell,
  Lock,
  Flag,
  Paperclip,
  Share2,
  ExternalLink,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import {
  ChatRichMessageContent,
  type ChatAttachment,
} from "@/components/chat/ChatRichMessageContent";
import { ChatSharePickerModal } from "@/components/chat/ChatSharePickerModal";
import { ReportUserModal } from "@/components/social/ReportUserModal";
import { useAuth } from "@/features/auth/AuthContext";
import { useRealtimeChat } from "@/hooks/useRealtimeChat";
import { apiClient, ApiError, apiRequest } from "@/lib/apiClient";
import { cn, formatDateVi } from "@/lib/utils";

interface SocialUser {
  id: string;
  display_name: string;
  avatar_url: string | null;
  role: string;
  bio?: string;
  mutual_friends_count?: number;
  community_posts_count?: number;
  suggestion_reason?: string;
  relation: "none" | "friends" | "sent" | "received";
}

interface FriendItem {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  is_online?: boolean;
  last_active_at?: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_is_mine?: boolean;
  unread_count?: number;
}

function formatMessengerRelativeTime(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "Vừa xong";
  if (mins < 60) return `${mins}p`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}g`;
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatPresenceLabel(isOnline?: boolean, lastActiveAt?: string | null): string {
  if (isOnline) return "Đang hoạt động";
  if (!lastActiveAt) return "Tin nhắn riêng tư đã mã hóa";
  const mins = Math.max(1, Math.floor((Date.now() - new Date(lastActiveAt).getTime()) / 60000));
  if (mins < 60) return `Hoạt động ${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hoạt động ${hrs} giờ trước`;
  return "Ngoại tuyến";
}

interface FriendReqItem {
  id: string;
  user_id: string;
  display_name: string;
  created_at: string | null;
}

interface DmItem {
  id: string;
  sender_id: string;
  content: string;
  message_type?: string;
  attachment?: ChatAttachment | null;
  media_url?: string | null;
  is_mine: boolean;
  created_at: string | null;
}

const ICEBREAKERS = [
  "Chào bạn, hôm nay của bạn thế nào?",
  "Rất vui được kết nối và đồng hành cùng bạn!",
  "Hôm nay bạn có điều gì muốn chia sẻ không?",
];

export default function SocialMessagesPage() {
  const { user } = useAuth();
  const [leftTab, setLeftTab] = useState<"chats" | "requests" | "discover">("chats");
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendReqItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendReqItem[]>([]);
  const [filterChatQ, setFilterChatQ] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<SocialUser[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [suggestions, setSuggestions] = useState<SocialUser[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const [selectedFriend, setSelectedFriend] = useState<FriendItem | null>(null);
  const [messages, setMessages] = useState<DmItem[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [confirmUnfriend, setConfirmUnfriend] = useState(false);
  const [sharePickerOpen, setSharePickerOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const selectedFriendIdRef = useRef<string | null>(null);
  selectedFriendIdRef.current = selectedFriend?.user_id ?? null;

  const loadSocial = useCallback(async () => {
    try {
      const [frList, reqs] = await Promise.all([
        apiClient.get<FriendItem[]>("/api/v1/social/friends"),
        apiClient.get<{ incoming: FriendReqItem[]; outgoing: FriendReqItem[] }>(
          "/api/v1/social/friends/requests"
        ),
      ]);
      const safeFriends = Array.isArray(frList) ? frList : [];
      setFriends(safeFriends);
      setIncoming(Array.isArray(reqs?.incoming) ? reqs.incoming : []);
      setOutgoing(Array.isArray(reqs?.outgoing) ? reqs.outgoing : []);
      setSelectedFriend((prev) => {
        if (!prev) return safeFriends[0] ?? null;
        return safeFriends.find((f) => f.user_id === prev.user_id) ?? safeFriends[0] ?? null;
      });
    } catch {
      // Ignore initial load error gracefully
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    setLoadingSuggestions(true);
    try {
      const rows = await apiClient.get<SocialUser[]>("/api/v1/social/users/suggestions?limit=15");
      setSuggestions(Array.isArray(rows) ? rows : []);
    } catch {
      // Ignore suggestions error gracefully
    } finally {
      setLoadingSuggestions(false);
    }
  }, []);

  useEffect(() => {
    void loadSocial();
    void loadSuggestions();
    // Periodically refresh online presence & conversation order
    const presenceTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void loadSocial();
    }, 20000);
    return () => clearInterval(presenceTimer);
  }, [loadSocial, loadSuggestions]);

  const loadMessages = useCallback(async (friendId: string, silent = false) => {
    if (!silent) setLoadingMsgs(true);
    try {
      const rows = await apiClient.get<DmItem[]>(
        `/api/v1/social/messages/${encodeURIComponent(friendId)}`
      );
      setMessages(Array.isArray(rows) ? rows : []);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : "Không thể tải tin nhắn.");
      }
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  }, []);

  const { isConnected: isRealtimeConnected } = useRealtimeChat({
    enabled: Boolean(user?.id),
    onSocialMessage: (ev) => {
      const isMine = user?.id ? ev.sender_id === user.id : false;
      const peerId = isMine ? ev.receiver_id : ev.sender_id;

      if (selectedFriendIdRef.current === peerId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === ev.id)) return prev;
          return [
            ...prev,
            {
              id: ev.id,
              sender_id: ev.sender_id,
              content: ev.content,
              message_type: ev.message_type || "text",
              attachment: (ev.attachment as ChatAttachment | null | undefined) ?? null,
              media_url: ev.media_url ?? null,
              is_mine: isMine,
              created_at: ev.created_at,
            },
          ];
        });
      }

      setFriends((prev) => {
        const idx = prev.findIndex((f) => f.user_id === peerId);
        if (idx === -1) {
          void loadSocial();
          return prev;
        }
        const isCurrentlyOpen = selectedFriendIdRef.current === peerId;
        const nextUnread =
          isMine || isCurrentlyOpen ? 0 : (prev[idx].unread_count ?? 0) + 1;
        const updated: FriendItem = {
          ...prev[idx],
          is_online: isMine ? prev[idx].is_online : true,
          last_message: ev.content,
          last_message_at: ev.created_at,
          last_message_is_mine: isMine,
          unread_count: nextUnread,
        };
        // Immediately bump conversation to the top of the list (like Messenger)
        return [updated, ...prev.filter((_, i) => i !== idx)];
      });
    },
    onSocialFriendUpdate: () => {
      void loadSocial();
    },
  });

  useEffect(() => {
    setConfirmUnfriend(false);
    if (selectedFriend) {
      void loadMessages(selectedFriend.user_id);
    } else {
      setMessages([]);
    }
  }, [selectedFriend?.user_id, loadMessages]);

  // Fallback silent sync only when SSE is momentarily disconnected
  useEffect(() => {
    if (isRealtimeConnected || !selectedFriend) return;
    const friendId = selectedFriend.user_id;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void loadMessages(friendId, true);
    }, 4000);
    return () => clearInterval(timer);
  }, [isRealtimeConnected, selectedFriend?.user_id, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages.length]);

  const filteredFriends = useMemo(() => {
    const q = filterChatQ.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.display_name.toLowerCase().includes(q) ||
        (f.last_message || "").toLowerCase().includes(q)
    );
  }, [friends, filterChatQ]);

  const handleSendMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !selectedFriend || uploadingMedia) return;
    setUploadingMedia(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("caption", draft.trim());
      const created = await apiRequest<DmItem>(
        `/api/v1/social/messages/${selectedFriend.user_id}/media`,
        { method: "POST", body: fd }
      );
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setFriends((prev) => {
        const target = prev.find((f) => f.user_id === selectedFriend.user_id);
        if (!target) return prev;
        const bumped: FriendItem = {
          ...target,
          last_message: created.content,
          last_message_at: created.created_at,
          last_message_is_mine: true,
          unread_count: 0,
        };
        return [bumped, ...prev.filter((f) => f.user_id !== selectedFriend.user_id)];
      });
      setDraft("");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể gửi ảnh/video (hỗ trợ ảnh ≤ 10MB, video MP4/MOV/WEBM ≤ 50MB)."
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleShareItemInChat = async (
    messageType: "share_exercise" | "share_post" | "share_expert",
    attachment: ChatAttachment
  ) => {
    if (!selectedFriend) return;
    setError(null);
    const shareText =
      messageType === "share_exercise"
        ? `Gợi ý bài tập cho bạn: ${attachment.title || ""}`
        : messageType === "share_expert"
        ? `Giới thiệu chuyên gia: ${attachment.full_name || attachment.title || ""}`
        : `Chia sẻ bài viết: ${attachment.title || ""}`;
    const created = await apiClient.post<DmItem>(
      `/api/v1/social/messages/${selectedFriend.user_id}`,
      {
        content: shareText,
        message_type: messageType,
        attachment,
      }
    );
    setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
    setFriends((prev) =>
      prev.map((f) =>
        f.user_id === selectedFriend.user_id
          ? { ...f, last_message: created.content, last_message_at: created.created_at }
          : f
      )
    );
  };

  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = searchQ.trim();
    if (!trimmed) {
      setHasSearched(false);
      void loadSuggestions();
      return;
    }
    setSearchingUsers(true);
    setHasSearched(true);
    try {
      const rows = await apiClient.get<SocialUser[]>(
        `/api/v1/social/users/search?q=${encodeURIComponent(trimmed)}`
      );
      setSearchResults(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tìm người dùng.");
    } finally {
      setSearchingUsers(false);
    }
  };

  const handleSendRequest = async (uid: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiClient.post("/api/v1/social/friends/request", { receiver_id: uid });
      setNotice("Đã gửi lời mời kết bạn.");
      setSearchResults((prev) =>
        prev.map((u) => (u.id === uid ? { ...u, relation: "sent" } : u))
      );
      setSuggestions((prev) =>
        prev.map((u) => (u.id === uid ? { ...u, relation: "sent" } : u))
      );
      void loadSocial();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể gửi lời mời kết bạn.");
    }
  };

  const handleRespond = async (reqId: string, action: "accept" | "decline") => {
    setError(null);
    try {
      await apiClient.patch(`/api/v1/social/friends/requests/${reqId}`, { action });
      await loadSocial();
      setNotice(action === "accept" ? "Đã chấp nhận lời mời kết bạn!" : "Đã từ chối lời mời.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể xử lý lời mời.");
    }
  };

  const handleUnfriend = async (friendId: string) => {
    setError(null);
    try {
      await apiClient.delete(`/api/v1/social/friends/${encodeURIComponent(friendId)}`);
      setConfirmUnfriend(false);
      setNotice("Đã hủy kết bạn.");
      await loadSocial();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể hủy kết bạn.");
    }
  };

  const sendMessageContent = async (text: string) => {
    if (!selectedFriend || !text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const msg = await apiClient.post<DmItem>(
        `/api/v1/social/messages/${encodeURIComponent(selectedFriend.user_id)}`,
        { content: text.trim() }
      );
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setDraft("");
      setFriends((prev) => {
        const target = prev.find((f) => f.user_id === selectedFriend.user_id);
        if (!target) return prev;
        const bumped: FriendItem = {
          ...target,
          last_message: msg.content,
          last_message_at: msg.created_at,
          last_message_is_mine: true,
          unread_count: 0,
        };
        return [bumped, ...prev.filter((f) => f.user_id !== selectedFriend.user_id)];
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể gửi tin nhắn.");
    } finally {
      setSending(false);
    }
  };

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessageContent(draft);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-10">
      {/* Compact Social Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--soft-blue)] text-[var(--soft-blue-text)] text-xs font-bold mb-1.5">
            <Lock className="w-3 h-3" />
            <span>KẾT NỐI BẠN BÈ • MÃ HÓA RIÊNG TƯ</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
            Tin nhắn &amp; Bạn bè
          </h1>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border",
              isRealtimeConnected
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                : "bg-[var(--surface-secondary)] text-ink-muted border-border"
            )}
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full",
                isRealtimeConnected ? "bg-emerald-500 animate-pulse" : "bg-ink-muted/50"
              )}
            />
            <span>{isRealtimeConnected ? "Trực tiếp" : "Đang kết nối..."}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadSocial()}
            className="min-h-[42px] px-4 py-2 rounded-full border border-border bg-[var(--card)] hover:border-primary text-xs font-semibold text-ink inline-flex items-center gap-2 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-primary" />
            <span>Làm mới</span>
          </button>
        </div>
      </header>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {/* Unified 3-Pane Social Messenger Shell */}
      <div className="rounded-[24px] border border-border bg-[var(--card)] shadow-[var(--shadow-card)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:h-[calc(100dvh-12rem)] lg:min-h-[460px] lg:max-h-[780px]">
        {/* LEFT PANE: Conversations / Requests / Discover */}
        <aside
          className={cn(
            "lg:col-span-5 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-border flex-col min-h-0 h-[calc(100dvh-11rem)] min-h-[420px] lg:h-auto bg-[var(--sidebar)]/70",
            mobileShowThread && selectedFriend ? "hidden lg:flex" : "flex"
          )}
        >
          {/* Segmented Tabs */}
          <div className="p-3 sm:p-3.5 border-b border-border space-y-3">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--surface-secondary)] border border-border">
              <button
                type="button"
                onClick={() => setLeftTab("chats")}
                className={cn(
                  "py-2 px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-all duration-150 whitespace-nowrap truncate",
                  leftTab === "chats"
                    ? "bg-[var(--card)] text-primary shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Chat ({friends.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftTab("requests")}
                className={cn(
                  "py-2 px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-all duration-150 relative inline-flex items-center justify-center gap-1 whitespace-nowrap",
                  leftTab === "requests"
                    ? "bg-[var(--card)] text-primary shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <span>Lời mời</span>
                {incoming.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                    {incoming.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLeftTab("discover")}
                className={cn(
                  "py-2 px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-all duration-150 whitespace-nowrap truncate",
                  leftTab === "discover"
                    ? "bg-[var(--card)] text-primary shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Tìm bạn
              </button>
            </div>
          </div>

          {/* Left Pane Tab Body */}
          <div key={leftTab} className="flex-1 overflow-y-auto p-3 space-y-2.5 tab-panel-enter">
            {leftTab === "chats" && (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={filterChatQ}
                    onChange={(e) => setFilterChatQ(e.target.value)}
                    placeholder="Lọc cuộc trò chuyện..."
                    className="w-full rounded-full bg-[var(--card)] border border-border pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted/75 focus:outline-none focus:border-primary"
                  />
                </div>

                {filteredFriends.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-3">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--sage-soft)] text-primary flex items-center justify-center">
                      <Users className="w-6 h-6" />
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Chưa có cuộc trò chuyện nào. Hãy tìm kiếm thành viên để kết nối nhé!
                    </p>
                    <button
                      type="button"
                      onClick={() => setLeftTab("discover")}
                      className="px-4 py-2 rounded-full bg-primary text-[var(--primary-foreground)] text-xs font-semibold"
                    >
                      Tìm bạn ngay
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {filteredFriends.map((f) => {
                      const active = selectedFriend?.user_id === f.user_id;
                      const unread = active ? 0 : (f.unread_count ?? 0);
                      const relTime = formatMessengerRelativeTime(f.last_message_at);
                      const previewText = f.last_message
                        ? `${f.last_message_is_mine ? "Bạn: " : ""}${f.last_message}`
                        : "Bắt đầu cuộc trò chuyện mới...";
                      return (
                        <li key={f.user_id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedFriend({ ...f, unread_count: 0 });
                              setMobileShowThread(true);
                              setConfirmUnfriend(false);
                              setFriends((prev) =>
                                prev.map((x) =>
                                  x.user_id === f.user_id ? { ...x, unread_count: 0 } : x
                                )
                              );
                            }}
                            className={cn(
                              "w-full text-left p-3 rounded-2xl border transition-all duration-150 flex items-center gap-3",
                              active
                                ? "bg-[var(--sage-soft)] border-primary/35 shadow-sm"
                                : unread > 0
                                  ? "bg-[var(--surface-secondary)]/85 border-primary/20 hover:bg-[var(--surface-secondary)]"
                                  : "bg-transparent border-transparent hover:bg-[var(--surface-secondary)]"
                            )}
                          >
                            <div className="relative shrink-0">
                              <div className="w-11 h-11 rounded-full overflow-hidden bg-[var(--card)] border border-primary/35 flex items-center justify-center font-bold text-sm text-primary">
                                {f.avatar_url ? (
                                  <img
                                    src={f.avatar_url}
                                    alt={f.display_name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  f.display_name.charAt(0).toUpperCase()
                                )}
                              </div>
                              <span
                                title={f.is_online ? "Đang hoạt động" : "Ngoại tuyến"}
                                className={cn(
                                  "absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--card)]",
                                  f.is_online ? "bg-emerald-500" : "bg-slate-400/60"
                                )}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p
                                  className={cn(
                                    "text-sm truncate",
                                    unread > 0 ? "font-extrabold text-ink" : "font-bold text-ink"
                                  )}
                                >
                                  {f.display_name}
                                </p>
                                {relTime && (
                                  <span
                                    className={cn(
                                      "text-[11px] shrink-0",
                                      unread > 0 ? "font-bold text-primary" : "text-ink-muted"
                                    )}
                                  >
                                    {relTime}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-0.5">
                                <p
                                  className={cn(
                                    "text-xs truncate",
                                    unread > 0 ? "font-semibold text-ink" : "text-ink-muted"
                                  )}
                                >
                                  {previewText}
                                </p>
                                {unread > 0 && (
                                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                                    {unread > 9 ? "9+" : unread}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}

            {leftTab === "requests" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-primary" />
                    <span>Lời mời đến ({incoming.length})</span>
                  </p>
                  {incoming.length === 0 ? (
                    <p className="p-4 rounded-2xl bg-[var(--card)] border border-border text-xs text-ink-muted text-center">
                      Chưa có lời mời kết bạn nào đang chờ.
                    </p>
                  ) : (
                    incoming.map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-2xl bg-[var(--card)] border border-border space-y-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-[var(--sage-soft)] text-primary flex items-center justify-center font-bold text-xs shrink-0">
                            {r.display_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink truncate">{r.display_name}</p>
                            <p className="text-[11px] text-ink-muted">Muốn kết bạn với bạn</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleRespond(r.id, "accept")}
                            className="min-h-[38px] rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" /> Chấp nhận
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespond(r.id, "decline")}
                            className="min-h-[38px] rounded-xl bg-[var(--surface-secondary)] border border-border text-xs font-semibold text-ink-muted hover:text-ink inline-flex items-center justify-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" /> Từ chối
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {outgoing.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-border">
                    <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Đã gửi ({outgoing.length})
                    </p>
                    {outgoing.map((o) => (
                      <div
                        key={o.id}
                        className="p-2.5 rounded-xl bg-[var(--card)] border border-border flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold text-ink truncate">{o.display_name}</span>
                        <span className="text-[11px] text-ink-muted">Đang chờ</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {leftTab === "discover" && (
              <div className="space-y-3.5">
                <form onSubmit={handleSearchUsers} className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQ}
                      onChange={(e) => {
                        setSearchQ(e.target.value);
                        if (!e.target.value.trim()) setHasSearched(false);
                      }}
                      placeholder="Tìm theo tên hoặc sở thích..."
                      className="w-full min-h-[40px] rounded-full bg-[var(--card)] border border-border pl-9 pr-3 text-xs text-ink focus:outline-none focus:border-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchingUsers}
                    className="min-h-[40px] px-4 rounded-full bg-primary text-[var(--primary-foreground)] text-xs font-semibold shrink-0"
                  >
                    Tìm
                  </button>
                </form>

                <div className="flex items-center justify-between px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span>
                      {hasSearched
                        ? `Kết quả tìm kiếm (${searchResults.length})`
                        : `Gợi ý kết bạn cho bạn (${suggestions.length})`}
                    </span>
                  </p>
                  {hasSearched ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQ("");
                        setHasSearched(false);
                      }}
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      Xem gợi ý
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void loadSuggestions()}
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      Làm mới
                    </button>
                  )}
                </div>

                {loadingSuggestions && !hasSearched ? (
                  <div className="space-y-2 animate-pulse">
                    <div className="h-16 rounded-2xl bg-[var(--card)] border border-border" />
                    <div className="h-16 rounded-2xl bg-[var(--card)] border border-border" />
                  </div>
                ) : (hasSearched ? searchResults : suggestions).length === 0 ? (
                  <p className="p-4 rounded-2xl bg-[var(--card)] border border-border text-xs text-ink-muted text-center leading-relaxed">
                    {hasSearched
                      ? "Không tìm thấy thành viên nào khớp từ khóa này."
                      : "Hiện chưa có gợi ý kết bạn mới. Hãy tham gia Cộng đồng chia sẻ để kết nối thêm bạn bè nhé!"}
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {(hasSearched ? searchResults : suggestions).map((u) => (
                      <li
                        key={u.id}
                        className="p-3.5 rounded-2xl bg-[var(--card)] border border-border space-y-2.5 hover:border-primary/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--sage-soft)] border border-primary/25 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                              {u.avatar_url ? (
                                <img
                                  src={u.avatar_url}
                                  alt={u.display_name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                u.display_name.charAt(0).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`/users/${u.id}`}
                                className="text-xs font-bold text-ink hover:text-primary hover:underline truncate block"
                              >
                                {u.display_name}
                              </Link>
                              <p className="text-[11px] text-primary font-medium truncate">
                                {u.suggestion_reason ||
                                  (String(u.role || "").toUpperCase() === "PROFESSIONAL"
                                    ? "Chuyên gia đồng hành"
                                    : "Thành viên Mind Trace")}
                              </p>
                            </div>
                          </div>

                          {u.relation === "none" ? (
                            <button
                              type="button"
                              onClick={() => handleSendRequest(u.id)}
                              className="px-3 py-1.5 rounded-full bg-[var(--sage-soft)] text-primary hover:bg-primary hover:text-[var(--primary-foreground)] text-xs font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
                            >
                              <UserPlus className="w-3.5 h-3.5" /> Kết bạn
                            </button>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-[var(--surface-secondary)] text-[11px] font-semibold text-ink-muted shrink-0">
                              {u.relation === "friends"
                                ? "Bạn bè"
                                : u.relation === "sent"
                                  ? "Đã gửi"
                                  : "Chờ duyệt"}
                            </span>
                          )}
                        </div>
                        {u.bio && (
                          <p className="text-[11px] text-ink-muted leading-relaxed line-clamp-2 pl-12">
                            {u.bio}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANE: Active Social Chat Window */}
        <section
          className={cn(
            "lg:col-span-7 xl:col-span-6 flex-col min-h-[420px] h-[calc(100dvh-11rem)] lg:h-auto lg:min-h-0 bg-[var(--card)]",
            mobileShowThread && selectedFriend ? "flex" : "hidden lg:flex"
          )}
        >
          {selectedFriend ? (
            <>
              {/* Chat Header */}
              <div className="px-3 sm:px-5 py-3 sm:py-4 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-[var(--card)]">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Quay lại danh sách trò chuyện"
                    className="lg:hidden min-h-[38px] min-w-[38px] rounded-full border border-border bg-[var(--surface-secondary)] flex items-center justify-center text-ink hover:border-primary shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--sage-soft)] border border-primary/35 flex items-center justify-center font-bold text-sm text-primary">
                      {selectedFriend.avatar_url ? (
                        <img
                          src={selectedFriend.avatar_url}
                          alt={selectedFriend.display_name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        selectedFriend.display_name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <span
                      className={cn(
                        "absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[var(--card)]",
                        selectedFriend.is_online ? "bg-emerald-500" : "bg-slate-400/60"
                      )}
                    />
                  </div>
                  <div className="min-w-0">
                    <Link
                      href={`/users/${selectedFriend.user_id}`}
                      className="text-sm font-bold text-ink hover:text-primary hover:underline truncate block"
                    >
                      {selectedFriend.display_name}
                    </Link>
                    <p
                      className={cn(
                        "text-[11px] flex items-center gap-1.5 font-medium",
                        selectedFriend.is_online ? "text-emerald-600 dark:text-emerald-400" : "text-ink-muted"
                      )}
                    >
                      {selectedFriend.is_online ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                      )}
                      <span>
                        {formatPresenceLabel(selectedFriend.is_online, selectedFriend.last_active_at)}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Link
                    href={`/users/${selectedFriend.user_id}`}
                    className="px-2.5 sm:px-3 py-1.5 rounded-full border border-border bg-[var(--surface-secondary)] hover:border-primary text-[11px] font-semibold text-ink inline-flex items-center gap-1"
                  >
                    <span className="hidden sm:inline">Trang cá nhân</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(true)}
                    title="Báo cáo người dùng này cho Admin"
                    className="px-2.5 sm:px-3 py-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-600 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-rose-500/15"
                  >
                    <Flag className="w-3 h-3" />
                    <span className="hidden sm:inline">Báo cáo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUnfriend((v) => !v)}
                    title="Hủy kết bạn"
                    className="xl:hidden px-2.5 py-1.5 rounded-full border border-border bg-[var(--surface-secondary)] hover:border-rose-400 hover:text-rose-600 text-[11px] font-semibold text-ink-muted inline-flex items-center gap-1"
                  >
                    <UserMinus className="w-3 h-3" />
                  </button>
                </div>
                {confirmUnfriend && (
                  <div className="xl:hidden w-full pt-2 mt-1 border-t border-border/60 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-rose-700 dark:text-rose-300">
                      Hủy kết bạn với {selectedFriend.display_name}?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleUnfriend(selectedFriend.user_id)}
                        className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold"
                      >
                        Đồng ý
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmUnfriend(false)}
                        className="px-3 py-1 rounded-lg bg-[var(--surface-secondary)] border border-border text-ink font-semibold"
                      >
                        Giữ lại
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Message Feed */}
              <div
                key={selectedFriend.user_id}
                className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 bg-[var(--bg)]/45 tab-panel-enter"
              >
                {loadingMsgs ? (
                  <div className="space-y-3 animate-pulse">
                    <div className="h-10 w-2/3 rounded-2xl bg-surface-muted" />
                    <div className="h-10 w-1/2 rounded-2xl bg-surface-muted ml-auto" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-4">
                    <div className="w-14 h-14 rounded-3xl bg-[var(--sage-soft)] text-primary flex items-center justify-center">
                      <Sparkles className="w-7 h-7" />
                    </div>
                    <div className="space-y-1 max-w-sm">
                      <p className="text-sm font-bold text-ink">
                        Gửi lời chào đến {selectedFriend.display_name}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Chọn nhanh một câu mở lời bên dưới hoặc tự gõ tin nhắn của bạn:
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 max-w-md">
                      {ICEBREAKERS.map((line) => (
                        <button
                          key={line}
                          type="button"
                          onClick={() => void sendMessageContent(line)}
                          className="px-3.5 py-2 rounded-full bg-[var(--card)] border border-border hover:border-primary hover:text-primary text-xs font-medium text-ink transition-colors shadow-sm"
                        >
                          {line}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m, idx) => {
                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const dayKey = m.created_at ? new Date(m.created_at).toDateString() : "";
                    const prevDayKey = prev?.created_at ? new Date(prev.created_at).toDateString() : "";
                    const showDay = Boolean(dayKey && dayKey !== prevDayKey);
                    const dayLabel = m.created_at
                      ? dayKey === new Date().toDateString()
                        ? "Hôm nay"
                        : new Date(m.created_at).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                          })
                      : "";
                    return (
                      <React.Fragment key={m.id}>
                        {showDay && (
                          <div className="flex justify-center my-2">
                            <span className="px-3 py-0.5 rounded-full bg-[var(--surface-secondary)] border border-border/70 text-[11px] font-semibold text-ink-muted">
                              {dayLabel}
                            </span>
                          </div>
                        )}
                        <div
                          className={cn(
                            "flex flex-col max-w-[88%] sm:max-w-[80%] soft-fade-in",
                            m.is_mine ? "ml-auto items-end" : "mr-auto items-start"
                          )}
                        >
                          <div
                            className={cn(
                              "px-4 py-2.5 text-sm leading-relaxed",
                              m.is_mine
                                ? "bg-gradient-to-br from-primary to-primary/85 text-[var(--primary-foreground)] rounded-2xl rounded-br-md shadow-md shadow-primary/15"
                                : "bg-[var(--card)] border border-border/80 text-ink rounded-2xl rounded-bl-md shadow-xs"
                            )}
                          >
                            <ChatRichMessageContent
                              content={m.content}
                              messageType={m.message_type}
                              attachment={m.attachment}
                              mediaUrl={m.media_url}
                              isMine={m.is_mine}
                            />
                          </div>
                          {m.created_at && (
                            <span className="text-[10px] text-ink-muted mt-1 px-1">
                              {formatDateVi(m.created_at)}
                              {m.is_mine ? " ✓✓" : ""}
                            </span>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Rich Pill Composer (Text + Image/Video + Share Exercise/Post) */}
              <form
                onSubmit={handleSendDm}
                className="p-2.5 sm:p-3.5 border-t border-border bg-[var(--card)] flex items-center gap-1.5 sm:gap-2"
              >
                <label
                  title="Gửi ảnh (≤10MB) hoặc video (≤50MB)"
                  className={cn(
                    "w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-border bg-[var(--surface-secondary)] hover:border-primary hover:text-primary text-ink-muted flex items-center justify-center cursor-pointer shrink-0 transition-colors",
                    uploadingMedia && "opacity-50 pointer-events-none"
                  )}
                >
                  <Paperclip className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                    onChange={handleSendMedia}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setSharePickerOpen(true)}
                  title="Chia sẻ bài tập hoặc bài viết Cộng đồng"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-border bg-[var(--surface-secondary)] hover:border-primary hover:text-primary text-ink-muted flex items-center justify-center shrink-0 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    uploadingMedia
                      ? "Đang tải tệp phương tiện lên..."
                      : `Nhắn tin cho ${selectedFriend.display_name}...`
                  }
                  className="flex-1 min-w-0 min-h-[42px] sm:min-h-[44px] rounded-full bg-[var(--surface-secondary)] border border-border px-3 sm:px-4 py-2 sm:py-2.5 text-sm text-ink placeholder:text-ink-muted/75 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors"
                />
                <button
                  type="submit"
                  disabled={sending || uploadingMedia || !draft.trim()}
                  aria-label="Gửi tin nhắn"
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full gradient-btn-primary flex items-center justify-center shrink-0 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-4">
              <div className="w-16 h-16 rounded-3xl bg-[var(--sage-soft)] text-primary flex items-center justify-center">
                <MessageSquare className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h2 className="text-base font-bold text-ink">
                  Chọn một cuộc trò chuyện để bắt đầu
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Kết nối bạn bè từ cộng đồng để lắng nghe, chia sẻ và động viên nhau trong không gian riêng tư được mã hóa.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setLeftTab("discover")}
                  className="min-h-[42px] px-5 py-2 rounded-full gradient-btn-primary text-xs font-semibold"
                >
                  Tìm bạn mới
                </button>
                <Link
                  href="/community"
                  className="min-h-[42px] px-5 py-2 rounded-full border border-border bg-[var(--surface-secondary)] text-xs font-semibold text-ink hover:border-primary inline-flex items-center"
                >
                  Ghé Cộng đồng chia sẻ
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT PANE: Friend Profile & Safety Info (XL desktop) */}
        <aside className="hidden xl:flex xl:col-span-3 border-l border-border flex-col p-5 bg-[var(--sidebar)]/50 space-y-5">
          {selectedFriend ? (
            <>
              <div className="text-center space-y-2.5 pt-2">
                <div className="w-16 h-16 mx-auto rounded-full overflow-hidden bg-[var(--sage-soft)] border-2 border-primary/40 flex items-center justify-center font-extrabold text-xl text-primary">
                  {selectedFriend.avatar_url ? (
                    <img
                      src={selectedFriend.avatar_url}
                      alt={selectedFriend.display_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    selectedFriend.display_name.charAt(0).toUpperCase()
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    <Link
                      href={`/users/${selectedFriend.user_id}`}
                      className="hover:text-primary hover:underline"
                    >
                      {selectedFriend.display_name}
                    </Link>
                  </h3>
                  <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                    Bạn bè đồng hành
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--card)] border border-border space-y-2 text-xs text-ink-muted leading-relaxed">
                <p className="font-bold text-ink flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  <span>Quyền riêng tư</span>
                </p>
                <p>
                  Toàn bộ tin nhắn giữa hai bạn được mã hóa Fernet trên máy chủ và chỉ hai bạn mới có thể đọc.
                </p>
              </div>

              <div className="mt-auto pt-4 border-t border-border space-y-2">
                <Link
                  href="/profile"
                  className="w-full min-h-[38px] rounded-xl border border-border bg-[var(--card)] hover:border-primary hover:text-primary text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Phân quyền xem trang cá nhân</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(true)}
                  className="w-full min-h-[38px] rounded-xl border border-rose-500/30 bg-rose-500/5 hover:bg-rose-500/15 text-xs font-semibold text-rose-600 inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Báo cáo người dùng này</span>
                </button>
                {!confirmUnfriend ? (
                  <button
                    type="button"
                    onClick={() => setConfirmUnfriend(true)}
                    className="w-full min-h-[40px] rounded-xl border border-border hover:border-rose-400 hover:text-rose-600 text-xs font-semibold text-ink-muted inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Hủy kết bạn</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2 text-xs">
                    <p className="font-semibold text-rose-700 dark:text-rose-300">
                      Xác nhận hủy kết bạn?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleUnfriend(selectedFriend.user_id)}
                        className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                      >
                        Đồng ý
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmUnfriend(false)}
                        className="flex-1 py-1.5 rounded-lg bg-[var(--card)] border border-border text-ink font-semibold"
                      >
                        Giữ lại
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="my-auto text-center space-y-2 text-xs text-ink-muted">
              <ShieldCheck className="w-8 h-8 mx-auto text-primary/70" />
              <p className="font-semibold text-ink">Không gian trò chuyện an toàn</p>
              <p>Chọn một người bạn để xem thông tin chi tiết và tùy chọn kết nối.</p>
            </div>
          )}
        </aside>
      </div>

      {/* Share Exercise / Post Picker Modal */}
      <ChatSharePickerModal
        open={sharePickerOpen}
        onClose={() => setSharePickerOpen(false)}
        onShare={handleShareItemInChat}
      />

      {/* Messenger-style Report User Modal */}
      {selectedFriend && (
        <ReportUserModal
          open={reportModalOpen}
          targetUserId={selectedFriend.user_id}
          targetDisplayName={selectedFriend.display_name}
          canGrantChatAccess
          onClose={() => setReportModalOpen(false)}
        />
      )}
    </div>
  );
}
