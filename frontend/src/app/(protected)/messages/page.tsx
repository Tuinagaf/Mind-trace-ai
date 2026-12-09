"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MessageSquare, Search, UserPlus, Check, X, Send, Users } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";

interface SocialUser {
  id: string;
  display_name: string;
  avatar_url: string | null;
  role: string;
  relation: "none" | "friends" | "sent" | "received";
}

interface FriendItem {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  last_message: string | null;
  last_message_at: string | null;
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
  is_mine: boolean;
  created_at: string | null;
}

export default function SocialMessagesPage() {
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendReqItem[]>([]);
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<SocialUser[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<FriendItem | null>(null);
  const [messages, setMessages] = useState<DmItem[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const loadSocial = useCallback(async () => {
    try {
      const [frList, reqs] = await Promise.all([
        apiClient.get<FriendItem[]>("/api/v1/social/friends"),
        apiClient.get<{ incoming: FriendReqItem[]; outgoing: FriendReqItem[] }>(
          "/api/v1/social/friends/requests"
        ),
      ]);
      setFriends(Array.isArray(frList) ? frList : []);
      setIncoming(Array.isArray(reqs?.incoming) ? reqs.incoming : []);
    } catch {
      // Ignore initial errors
    }
  }, []);

  useEffect(() => {
    void loadSocial();
  }, [loadSocial]);

  const loadMessages = useCallback(async (friendId: string) => {
    try {
      const rows = await apiClient.get<DmItem[]>(
        `/api/v1/social/messages/${encodeURIComponent(friendId)}`
      );
      setMessages(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tải tin nhắn.");
    }
  }, []);

  useEffect(() => {
    if (selectedFriend) {
      void loadMessages(selectedFriend.user_id);
    }
  }, [selectedFriend, loadMessages]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const rows = await apiClient.get<SocialUser[]>(
        `/api/v1/social/users/search?q=${encodeURIComponent(searchQ)}`
      );
      setSearchResults(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tìm người dùng.");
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể gửi lời mời kết bạn.");
    }
  };

  const handleRespond = async (reqId: string, action: "accept" | "decline") => {
    setError(null);
    try {
      await apiClient.patch(`/api/v1/social/friends/requests/${reqId}`, { action });
      await loadSocial();
      setNotice(action === "accept" ? "Đã chấp nhận lời mời kết bạn." : "Đã từ chối lời mời.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể xử lý lời mời.");
    }
  };

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriend || !draft.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const msg = await apiClient.post<DmItem>(
        `/api/v1/social/messages/${encodeURIComponent(selectedFriend.user_id)}`,
        { content: draft.trim() }
      );
      setMessages((prev) => [...prev, msg]);
      setDraft("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể gửi tin nhắn.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <header className="border-b border-border pb-4 space-y-1">
        <h1 className="text-2xl font-extrabold text-ink flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-primary" />
          <span>Tin nhắn & Bạn bè cộng đồng</span>
        </h1>
        <p className="text-xs text-ink-muted">
          Tìm kiếm, kết bạn và trò chuyện 1-1 mã hóa Fernet cùng những người đồng hành tích cực.
        </p>
      </header>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Search + Requests + Friends */}
        <div className="lg:col-span-4 space-y-4">
          <Card className="p-4 space-y-3">
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Tìm bạn theo tên..."
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl pl-9 pr-3 text-xs text-ink"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] px-3 rounded-xl bg-primary text-white text-xs font-semibold"
              >
                Tìm
              </button>
            </form>

            {searchResults.length > 0 && (
              <ul className="space-y-2 pt-2 border-t border-border">
                {searchResults.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink truncate">{u.display_name}</span>
                    {u.relation === "none" ? (
                      <button
                        type="button"
                        onClick={() => handleSendRequest(u.id)}
                        className="px-2.5 py-1 rounded-lg bg-primary/15 text-primary font-semibold inline-flex items-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Kết bạn
                      </button>
                    ) : (
                      <span className="text-[11px] text-ink-muted">{u.relation}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {incoming.length > 0 && (
            <Card className="p-4 space-y-2.5">
              <h2 className="text-xs font-bold text-ink">Lời mời kết bạn ({incoming.length})</h2>
              {incoming.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface-muted">
                  <span className="text-xs font-semibold text-ink truncate">{r.display_name}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => handleRespond(r.id, "accept")}
                      className="p-1.5 rounded-lg bg-primary text-white"
                      aria-label="Chấp nhận"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRespond(r.id, "decline")}
                      className="p-1.5 rounded-lg bg-surface border border-border text-ink-muted"
                      aria-label="Từ chối"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </Card>
          )}

          <Card className="p-4 space-y-2.5">
            <h2 className="text-xs font-bold text-ink flex items-center gap-1.5">
              <Users className="w-4 h-4 text-primary" />
              <span>Bạn bè ({friends.length})</span>
            </h2>
            {friends.length === 0 ? (
              <p className="text-xs text-ink-muted">Chưa có bạn bè. Hãy tìm kiếm ở trên để kết nối.</p>
            ) : (
              <ul className="space-y-1.5">
                {friends.map((f) => {
                  const active = selectedFriend?.user_id === f.user_id;
                  return (
                    <li key={f.user_id}>
                      <button
                        type="button"
                        onClick={() => setSelectedFriend(f)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors ${
                          active
                            ? "bg-primary/10 border-primary text-ink"
                            : "bg-surface-muted border-border text-ink-muted hover:text-ink"
                        }`}
                      >
                        <p className="text-xs font-bold text-ink truncate">{f.display_name}</p>
                        {f.last_message && (
                          <p className="text-[11px] text-ink-muted truncate mt-0.5">{f.last_message}</p>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Right: Chat Box */}
        <Card className="lg:col-span-8 p-5 flex flex-col min-h-[460px]">
          {!selectedFriend ? (
            <div className="flex-1 flex items-center justify-center text-xs text-ink-muted">
              Chọn một người bạn bên trái để bắt đầu trò chuyện mã hóa 1-1.
            </div>
          ) : (
            <>
              <div className="border-b border-border pb-3 mb-4 flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink">{selectedFriend.display_name}</h2>
                <span className="text-[11px] text-primary font-semibold">Mã hóa Fernet</span>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[340px] pr-1">
                {messages.map((m) => (
                  <div key={m.id} className={`flex ${m.is_mine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-xs ${
                        m.is_mine
                          ? "bg-primary text-white rounded-br-sm"
                          : "bg-surface-muted text-ink border border-border rounded-bl-sm"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendDm} className="mt-4 pt-3 border-t border-border flex gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Nhập tin nhắn..."
                  className="flex-1 min-h-[42px] bg-surface-muted border border-border rounded-xl px-3.5 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="min-h-[42px] px-4 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi</span>
                </button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
