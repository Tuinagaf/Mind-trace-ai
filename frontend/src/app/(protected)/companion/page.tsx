"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  BotMessageSquare,
  Send,
  Sparkles,
  ShieldAlert,
  PhoneCall,
  User,
  Heart,
  RefreshCw,
  AlertCircle,
  HelpCircle
} from "lucide-react";
import { CRISIS_HOTLINE_VI } from "@/lib/utils";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import { COPY_VI } from "../../../../../shared/copy/vi";

interface ChatMessage {
  id: string;
  sender: "user" | "companion";
  text: string;
  isCrisisAlert?: boolean;
  timestamp: string;
}

export default function CompanionPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg_init",
      sender: "companion",
      text: "Xin chào bạn, mình là Trợ lý AI Đồng hành Mind Trace. Mình ở đây để lắng nghe bạn chia sẻ về cảm xúc, những điều băn khoăn hay những áp lực bạn đang trải qua hôm nay. Bạn đang cảm thấy thế nào?",
      timestamp: "17:00",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [hasCrisisTrigger, setHasCrisisTrigger] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Safety keyword detector for crisis escalation
  const checkCrisisKeywords = (text: string): boolean => {
    const crisisKeywords = [
      "tự tử",
      "chết",
      "tự hại",
      "muốn chết",
      "không muốn sống",
      "kết thúc cuộc sống",
      "cắt cổ tay",
      "nhảy lầu",
      "uống thuốc ngủ",
      "chấm dứt tất cả",
    ];
    const lower = text.toLowerCase();
    return crisisKeywords.some((kw) => lower.includes(kw));
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isTyping || inFlightRef.current) return;
    inFlightRef.current = true;
    idempotencyKeyRef.current =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const userMsg: ChatMessage = {
      id: "user_" + Date.now(),
      sender: "user",
      text: inputText,
      timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    const currentInput = inputText;
    setInputText("");
    setIsTyping(true);

    // Explicit Safety Layer: Crisis Signal Detection
    const isCrisis = checkCrisisKeywords(currentInput);
    if (isCrisis) {
      setHasCrisisTrigger(true);
      setTimeout(() => {
        const crisisResponse: ChatMessage = {
          id: "comp_" + Date.now(),
          sender: "companion",
          text: `Mình nhận thấy bạn đang trải qua cảm giác vô cùng đau đớn và bế tắc. Xin hãy nhớ rằng tính mạng và sự hiện diện của bạn vô cùng quý giá. Mình là một hệ thống AI hỗ trợ và không thể thay thế can thiệp y tế khẩn cấp. 

Xin vui lòng liên hệ ngay với Đường dây nóng Hỗ trợ Tâm lý Quốc gia: **${CRISIS_HOTLINE_VI.phone}** hoặc Cấp cứu Y tế **${CRISIS_HOTLINE_VI.emergencyPhone}** để có chuyên viên đồng hành trực tiếp cùng bạn lúc này.`,
          isCrisisAlert: true,
          timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
        };
        setMessages((prev) => [...prev, crisisResponse]);
        setIsTyping(false);
      }, 800);
      return;
    }

    // Try calling backend AI Chat or fallback to supportive response
    setErrorMsg(null);
    try {
      const data = await apiClient.post<{ reply: string; is_crisis_signal?: boolean }>(
        "/ai/chat",
        {
          message: currentInput,
        },
        {
          headers: {
            "Idempotency-Key": idempotencyKeyRef.current,
          },
        }
      );
      if (data.is_crisis_signal) {
        setHasCrisisTrigger(true);
        setCrisisMessage(data.reply);
        setCrisisOpen(true);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: "comp_" + Date.now(),
          sender: "companion",
          text: data.reply,
          isCrisisAlert: Boolean(data.is_crisis_signal),
          timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setErrorMsg(COPY_VI.companion.loginRequired);
          return;
        }
        if (err.is_crisis_signal) {
          setHasCrisisTrigger(true);
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setErrorMsg(err.message);
        }
      }
      setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          {
            id: "comp_" + Date.now(),
            sender: "companion",
            text: "Mình luôn ở đây để lắng nghe. Bạn có thể dành thêm thời gian viết ra những suy nghĩ của mình vào phần Nhật ký cảm xúc để giải tỏa tâm trí nhé.",
            timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      }, 700);
    } finally {
      idempotencyKeyRef.current = null;
      inFlightRef.current = false;
      setIsTyping(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-12 flex flex-col h-[calc(100vh-8rem)]">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4A6B5D] to-[#6B8CAE] p-[1px] shadow-glow flex items-center justify-center">
            <div className="w-full h-full bg-[#FAF8F5] rounded-xl flex items-center justify-center">
              <BotMessageSquare className="w-4 h-4 text-[#9A5D3F]" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-[#232925]">Trợ Lý AI Đồng Hành</h2>
              <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
            </div>
            <p className="text-[10px] text-[#646D67]">Hỗ trợ lắng nghe & điều hòa cảm xúc 24/7</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-[#646D67] hidden sm:inline">
            Không thay thế nhà trị liệu tâm lý
          </span>
        </div>
      </div>

      {/* Persistent Crisis Help Banner if triggered */}
      {hasCrisisTrigger && (
        <div className="p-3 rounded-xl bg-[#F3EFE9] border-2 border-[#9A5D3F] flex items-center justify-between text-xs text-[#232925]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#9A5D3F] animate-bounce" />
            <span>Bạn đang trong giai đoạn khó khăn? Đừng ngại liên hệ người giúp đỡ:</span>
          </div>
          <a
            href={`tel:${CRISIS_HOTLINE_VI.phone}`}
            className="px-3 py-1 rounded-lg bg-[#9A5D3F] text-white font-bold text-xs flex items-center gap-1"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>{CRISIS_HOTLINE_VI.phone}</span>
          </a>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto space-y-4 p-4 astra-card">
        {messages.map((msg) => {
          const isUser = msg.sender === "user";
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
            >
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs flex-shrink-0 ${
                  isUser
                    ? "bg-[#4A6B5D] text-white"
                    : "bg-[#F3EFE9] border border-[#4A6B5D]/50 text-[#9A5D3F]"
                }`}
              >
                {isUser ? <User className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
              </div>

              <div
                className={`max-w-[80%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                  msg.isCrisisAlert
                    ? "bg-[#F3EFE9] border-2 border-[#9A5D3F] text-[#232925]"
                    : isUser
                    ? "bg-[#4A6B5D] text-white rounded-tr-none"
                    : "bg-[#FFFFFF] border border-[#E6E1D8] text-[#232925] rounded-tl-none"
                }`}
              >
                <p className="whitespace-pre-line">{msg.text}</p>
                <span className="text-[9px] opacity-60 mt-1 block text-right">{msg.timestamp}</span>
              </div>
            </div>
          );
        })}

        {isTyping && (
          <div className="flex items-center gap-2 text-xs text-[#646D67] pl-2">
            <Sparkles className="w-3.5 h-3.5 animate-spin text-[#4A6B5D]" />
            <span>Mind Trace AI đang lắng nghe và suy ngẫm...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Box */}
      <form onSubmit={handleSendMessage} className="relative">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Tâm sự cùng Mind Trace AI (Tiếng Việt)..."
          className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-2xl pl-4 pr-12 py-3 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || isTyping}
          className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl gradient-btn-primary text-white disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      <p className="text-[9px] text-[#646D67] text-center">
        AI không kê đơn thuốc, không đưa ra chẩn đoán tâm thần chính thức. Mọi thông tin tuân thủ quy chuẩn bảo mật y tế.
      </p>
      {errorMsg && <p className="text-xs text-red-400 text-center">{errorMsg}</p>}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}

