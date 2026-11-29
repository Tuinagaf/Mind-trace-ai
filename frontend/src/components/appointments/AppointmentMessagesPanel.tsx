"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  formatDateTimeVi,
  listAppointmentMessages,
  MAX_MESSAGE_LENGTH,
  sendAppointmentMessage,
  type AppointmentMessageItem,
} from "@/lib/appointmentsApi";
import { COPY_VI } from "../../../../shared/copy/vi";

interface AppointmentMessagesPanelProps {
  appointmentId: string;
}

export function AppointmentMessagesPanel({ appointmentId }: AppointmentMessagesPanelProps) {
  const [messages, setMessages] = useState<AppointmentMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await listAppointmentMessages(appointmentId);
      setMessages(data);
    } catch {
      setErrorMsg(COPY_VI.appointmentsFlow.messagesLoadError);
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  async function handleSend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = content.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setErrorMsg(COPY_VI.appointmentsFlow.messagesTooLong);
      return;
    }

    setSending(true);
    try {
      const created = await sendAppointmentMessage(appointmentId, trimmed);
      setMessages((prev) => [...prev, created]);
      setContent("");
    } catch {
      setErrorMsg(COPY_VI.appointmentsFlow.messagesSendError);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={2} />
      ) : messages.length === 0 ? (
        <p className="text-xs text-ink-muted">{COPY_VI.appointmentsFlow.messagesEmpty}</p>
      ) : (
        <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
          {messages.map((m) => (
            <li
              key={m.id}
              className="rounded-lg border border-border bg-surface p-2.5 text-xs text-ink"
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-ink-muted">
                <span className="font-semibold text-ink">{m.sender_display_name}</span>
                <span>{formatDateTimeVi(m.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap">{m.content}</p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleSend} className="space-y-2">
        <textarea
          rows={2}
          maxLength={MAX_MESSAGE_LENGTH}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={COPY_VI.appointmentsFlow.messagesPlaceholder}
          className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted">
            {content.length}/{MAX_MESSAGE_LENGTH}
          </span>
          <Button
            type="submit"
            variant="primary"
            disabled={sending || !content.trim()}
            className="motion-reduce:transition-none"
          >
            {sending
              ? COPY_VI.appointmentsFlow.messagesSendingBtn
              : COPY_VI.appointmentsFlow.messagesSendBtn}
          </Button>
        </div>
      </form>
    </div>
  );
}
