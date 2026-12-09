"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  PhoneCall,
  Brain,
  BookOpen,
  Layers,
  UserCheck,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  BotMessageSquare,
  Activity,
  Lock,
  Smile,
  Frown,
  Zap,
  Wind,
  Flame,
  PlayCircle,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { AnimatedLogo3D } from "@/components/landing/AnimatedLogo3D";
import { DailyTarotExperience } from "@/components/tarot/DailyTarotExperience";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";

const MOODS = [
  {
    id: 0,
    label: "Bình yên & Thư thái",
    icon: Wind,
    aiMessage:
      "Tâm trí bạn đang ở trạng thái cân bằng tuyệt vời. Đây là thời điểm lý tưởng để ghi chép lại những điều biết ơn hoặc rút một lá bài Tarot chiêm nghiệm hướng đi mới.",
    recommendPath: "/dashboard",
    recommendAction: "Vào Bảng điều khiển",
  },
  {
    id: 1,
    label: "Căng thẳng & Áp lực",
    icon: Zap,
    aiMessage:
      "Bạn đang gánh vác nhiều kỳ vọng. Hãy thả lỏng bờ vai, hít sâu 3 nhịp và để Trợ lý AI lắng nghe những vướng bận của bạn hôm nay.",
    recommendPath: "/companion",
    recommendAction: "Tâm sự cùng Trợ lý AI",
  },
  {
    id: 2,
    label: "Mệt mỏi & Buồn bã",
    icon: Frown,
    aiMessage:
      "Cảm xúc buồn bã cũng là một phần tự nhiên cần được tôn trọng. Hãy làm bài sàng lọc DASS-21 hoặc chia sẻ vài dòng nhật ký mã hóa riêng tư.",
    recommendPath: "/screening",
    recommendAction: "Sàng lọc Tâm lý DASS-21",
  },
  {
    id: 3,
    label: "Lo âu & Bồn chồn",
    icon: Flame,
    aiMessage:
      "Cảm giác bất an thường đến khi tâm trí cố kiểm soát những điều chưa xảy ra. Hãy thử lộ trình thích ứng phục hồi năng lượng nhẹ nhàng.",
    recommendPath: "/wellness-plan",
    recommendAction: "Mở Lộ trình thích ứng",
  },
  {
    id: 4,
    label: "Hân hoan & Hy vọng",
    icon: Smile,
    aiMessage:
      "Năng lượng tích cực lan tỏa! Hãy ghi lại khoảnh khắc rạng rỡ này vào Nhật ký cảm xúc để làm điểm tựa tinh thần cho những ngày mưa.",
    recommendPath: "/journal",
    recommendAction: "Ghi chép Nhật ký",
  },
];

const FEATURE_CARDS = [
  {
    title: "Trợ lý AI Tâm sự 24/7",
    desc: "Lắng nghe thấu cảm bằng tiếng Việt, tích hợp Gemini thật và bảo vệ an toàn khủng hoảng.",
    icon: BotMessageSquare,
    badge: "AI 24/7",
    href: "/companion",
  },
  {
    title: "Sàng lọc DASS-21 & PHQ-9",
    desc: "Đánh giá chuẩn hóa 3 trục Trầm cảm · Lo âu · Stress, nối liền mạch với chuyên gia.",
    icon: Brain,
    badge: "DASS-21",
    href: "/screening",
  },
  {
    title: "Lộ trình thích ứng 4 nguồn",
    desc: "Tự điều chỉnh cường độ theo cảm xúc 7 ngày, check-in năng lượng, sàng lọc & thói quen.",
    icon: Activity,
    badge: "Wellness",
    href: "/wellness-plan",
  },
  {
    title: "Kết nối Chuyên gia 1-1",
    desc: "Đặt lịch khung giờ thực, chia sẻ tóm tắt có đồng thuận và trò chuyện 1-1 mã hóa.",
    icon: UserCheck,
    badge: "Chuyên gia",
    href: "/experts",
  },
  {
    title: "Nhật ký & Cộng đồng ẩn danh",
    desc: "Mã hóa Fernet từng dòng nhật ký riêng tư; không gian chia sẻ tích cực, tôn trọng ẩn danh.",
    icon: BookOpen,
    badge: "Bảo mật",
    href: "/community",
  },
  {
    title: "Rút bài Tarot 3D hàng ngày",
    desc: "Chiêm nghiệm nội tâm dịu nhẹ với bộ 5 lá bài lật 3D và câu hỏi phản chiếu sâu sắc.",
    icon: Layers,
    badge: "Tarot 3D",
    href: "/tarot",
  },
];

export default function LandingPage() {
  const { isAuthenticated, adminRoles, expertApplicationStatus } = useAuth();
  const [selectedMood, setSelectedMood] = useState(0);
  const currentMood = MOODS[selectedMood];

  const primaryHref = isAuthenticated
    ? (adminRoles ?? []).length > 0
      ? "/admin"
      : expertApplicationStatus === "approved"
      ? "/professional"
      : "/dashboard"
    : "/register";

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <LandingHeader themeSwitcher={<ThemeSwitcher />} />

      {/* HERO SECTION (2-column + 3D Animated Logo) */}
      <section className="relative overflow-x-clip">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-[72vh] py-10 lg:py-14 flex items-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            <div className="lg:col-span-6 lg:pr-6 space-y-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/15 border border-primary/30 text-primary text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>HỆ SINH THÁI CHĂM SÓC SỨC KHỎE TINH THẦN</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-extrabold tracking-tight leading-[1.2] text-ink">
                <span className="block">Lắng Nghe Tâm Trí • Thấu Hiểu Cảm Xúc</span>
                <span className="block mt-2 text-primary">
                  Chăm Sóc Sức Khỏe Tinh Thần Cùng AI
                </span>
              </h1>

              <p className="text-sm sm:text-base text-ink-muted max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Không gian dịu nhẹ giúp bạn tự theo dõi cảm xúc qua thang đánh giá DASS-21, viết nhật ký mã hóa riêng tư, trò chuyện cùng Trợ lý AI đồng cảm và kết nối chuyên gia tâm lý khi cần.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
                <Link
                  href={primaryHref}
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full bg-primary text-white text-sm font-semibold whitespace-nowrap shadow-sm hover:opacity-90 transition-opacity"
                >
                  <span>{isAuthenticated ? "Tiếp tục hành trình của bạn" : "Đăng ký miễn phí ngay"}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full bg-surface hover:bg-surface-muted border border-border text-ink text-sm font-semibold whitespace-nowrap transition-colors"
                >
                  <PlayCircle className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <span>Xem cách hoạt động</span>
                </a>
              </div>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                  Tự đánh giá DASS-21 chuẩn hóa
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-primary shrink-0" />
                  Mã hóa Fernet & Identity Vault
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                  Hỗ trợ tham khảo, không thay thế chuyên gia
                </span>
              </div>
            </div>

            <div className="lg:col-span-6 flex items-center justify-center">
              <AnimatedLogo3D />
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE 5-MOOD EMOTIONAL WIDGET */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="astra-card p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-xl font-extrabold text-ink">
              Hôm nay tâm trí bạn đang cảm thấy thế nào?
            </h2>
            <p className="text-xs text-ink-muted">
              Chạm vào một trạng thái để nhận gợi ý dịu nhẹ ngay lập tức.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {MOODS.map((m) => {
              const Icon = m.icon;
              const active = selectedMood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMood(m.id)}
                  className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold border inline-flex items-center gap-2 transition-all motion-reduce:transition-none ${
                    active
                      ? "bg-primary text-white border-primary shadow-sm scale-[1.02]"
                      : "bg-surface-muted text-ink border-border hover:border-primary"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-surface-muted border border-primary/30 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <p className="text-sm text-ink leading-relaxed">{currentMood.aiMessage}</p>
            <Link
              href={isAuthenticated ? currentMood.recommendPath : "/login"}
              className="min-h-[42px] px-5 rounded-full bg-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 shrink-0"
            >
              <span>{currentMood.recommendAction}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* EMBEDDED DAILY TAROT 3D EXPERIENCE */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        <DailyTarotExperience variant="section" />
      </div>

      {/* HOW IT WORKS / ECOSYSTEM GRID */}
      <section id="how-it-works" className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-2xl font-extrabold text-ink">Hệ sinh thái đồng hành toàn diện</h2>
          <p className="text-xs sm:text-sm text-ink-muted">
            Mọi công cụ tự chăm sóc tinh thần, kết nối chuyên gia và bảo mật dữ liệu trong một không gian thống nhất.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                href={isAuthenticated ? card.href : "/login"}
                className="astra-card p-6 space-y-3 group hover:-translate-y-1 transition-all duration-200 motion-reduce:transition-none"
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-surface-muted border border-border text-ink-muted">
                    {card.badge}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink group-hover:text-primary transition-colors">
                  {card.title}
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">{card.desc}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* CRISIS SAFETY FOOTER */}
      <footer className="mt-auto border-t border-border bg-surface py-6 px-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-2 text-ink font-semibold">
            <PhoneCall className="w-4 h-4 text-accent shrink-0" />
            <span>
              Hỗ trợ khẩn cấp 24/7: Đường dây nóng tâm lý 1900 599 930 • Cấp cứu y tế 115
            </span>
          </div>
          <div className="flex items-center gap-2">
            <BrandLogo size="xs" />
            <span>Mind Trace AI • Đồng hành sức khỏe tinh thần bằng tiếng Việt</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
