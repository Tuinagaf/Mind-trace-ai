"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";

const SPARKLES = [
  { top: "14%", left: "18%", size: 10, delay: "0s" },
  { top: "20%", right: "16%", size: 8, delay: "1.4s" },
  { bottom: "32%", left: "12%", size: 7, delay: "2.7s" },
  { bottom: "28%", right: "14%", size: 9, delay: "3.9s" },
];

export function AnimatedLogo3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      aria-label="Biểu tượng 3D Mind Trace AI"
      className={`relative mx-auto flex flex-col items-center justify-center w-[280px] h-[310px] sm:w-[360px] sm:h-[390px] lg:w-[420px] lg:h-[440px] select-none ${
        !isInView ? "hero-anim-paused" : ""
      }`}
      style={{ perspective: "1000px" }}
    >
      {/* 1. Ambient Soft Glow behind logo */}
      <div
        aria-hidden="true"
        className="hero-ambient-glow pointer-events-none absolute inset-6 rounded-full blur-3xl bg-gradient-to-tr from-sky-300/35 via-emerald-300/30 to-teal-200/20 dark:from-teal-500/20 dark:via-sky-500/15 dark:to-transparent"
      />

      {/* 2. Dual Orbit Light Rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center z-0"
        style={{ transformStyle: "preserve-3d" }}
      >
        <div className="hero-orbit-primary absolute w-[248px] h-[248px] sm:w-[320px] sm:h-[320px] lg:w-[380px] lg:h-[380px] rounded-full border border-sky-500/30 dark:border-teal-300/25">
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-sky-500/75 dark:bg-teal-300/80 shadow-sm" />
        </div>

        <div className="hero-orbit-secondary hidden sm:block absolute w-[280px] h-[280px] lg:w-[336px] lg:h-[336px] rounded-full border border-teal-700/20 dark:border-sky-300/20">
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-teal-700/55 dark:bg-sky-300/65" />
        </div>
      </div>

      {/* 3. Staggered Gentle Sparkles */}
      {SPARKLES.map((sp, i) => (
        <svg
          key={i}
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="hero-sparkle pointer-events-none absolute z-10 text-sky-500/80 dark:text-sky-300/80"
          style={{
            top: sp.top,
            bottom: sp.bottom,
            left: sp.left,
            right: sp.right,
            width: sp.size,
            height: sp.size,
            animationDelay: sp.delay,
          }}
        >
          <path
            d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z"
            fill="currentColor"
          />
        </svg>
      ))}

      {/* 4. Floating 3D Transparent Logo */}
      <div
        className="hero-logo-float relative z-20 w-[210px] h-[210px] sm:w-[270px] sm:h-[270px] lg:w-[320px] lg:h-[320px] -mt-6"
        style={{ transformStyle: "preserve-3d" }}
      >
        <Image
          src="/branding/logotachnen.png"
          alt="Logo Mind Trace AI — Hai bàn tay nâng đỡ tâm trí và chim hạc bình an"
          width={360}
          height={360}
          priority
          className="w-full h-full object-contain drop-shadow-lg dark:brightness-110"
        />
      </div>

      {/* 5. Pearl-White / Soft-Glass Circular 3D Pedestal underneath logo */}
      <div
        aria-hidden="true"
        className="relative z-10 -mt-5 sm:-mt-6 flex items-center justify-center"
        style={{ perspective: "650px" }}
      >
        <div className="relative w-[200px] h-[54px] sm:w-[260px] sm:h-[66px] lg:w-[304px] lg:h-[74px] rounded-full border border-teal-700/20 dark:border-teal-300/30 bg-gradient-to-b from-white via-teal-50/90 to-emerald-100/75 dark:from-slate-800 dark:via-slate-900 dark:to-slate-950 shadow-xl transition-colors motion-reduce:transition-none">
          <div className="absolute inset-1.5 rounded-full border border-sky-400/35 dark:border-teal-300/20" />
          <div className="hero-platform-shadow absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[56%] h-[42%] rounded-full blur-md bg-teal-800/30 dark:bg-black/65" />
        </div>
      </div>
    </div>
  );
}
