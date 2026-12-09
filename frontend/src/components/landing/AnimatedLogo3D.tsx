"use client";

import React, { useEffect, useRef, useState } from "react";

const SPARKLES = [
  { top: "14%", left: "18%", size: 10, delay: "0s" },
  { top: "20%", right: "16%", size: 8, delay: "1.4s" },
  { bottom: "32%", left: "12%", size: 7, delay: "2.7s" },
  { bottom: "28%", right: "14%", size: 9, delay: "3.9s" },
];

export function AnimatedLogo3D() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(true);

  // Tự động tạm dừng CSS animation khi Hero cuộn khỏi viewport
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
      className={`relative mx-auto flex flex-col items-center justify-center w-[280px] h-[310px] sm:w-[360px] sm:h-[390px] lg:w-[440px] lg:h-[460px] select-none ${
        !isInView ? "hero-anim-paused" : ""
      }`}
      style={{ perspective: "1000px" }}
    >
      {/* 1. Ambient Soft Glow behind logo */}
      <div
        aria-hidden="true"
        className="hero-ambient-glow hero-ambient-surface pointer-events-none absolute inset-6 rounded-full blur-3xl"
      />

      {/* 2. Dual Counter-Rotating 3D Orbit Light Rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center z-0"
        style={{ transformStyle: "preserve-3d" }}
      >
        <div className="hero-orbit-primary absolute w-[248px] h-[248px] sm:w-[320px] sm:h-[320px] lg:w-[390px] lg:h-[390px] rounded-full border border-primary/35">
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-primary/80" />
        </div>

        <div className="hero-orbit-secondary hidden sm:block absolute w-[280px] h-[280px] lg:w-[344px] lg:h-[344px] rounded-full border border-primary/20">
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-primary/60" />
        </div>
      </div>

      {/* 3. Subtle Staggered Sparkles */}
      {SPARKLES.map((sp, i) => (
        <svg
          key={i}
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="hero-sparkle pointer-events-none absolute z-10 text-primary"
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
        className="hero-logo-float relative z-20 w-[210px] h-[210px] sm:w-[275px] sm:h-[275px] lg:w-[330px] lg:h-[330px] -mt-6"
        style={{ transformStyle: "preserve-3d" }}
      >
        <img
          src="/branding/logotachnen.png"
          alt="Logo Mind Trace AI — Hai bàn tay nâng đỡ tâm trí và chim hạc bình an"
          className="w-full h-full object-contain drop-shadow-md"
        />
      </div>

      {/* 5. Minimalist Circular 3D Pedestal + Synced Shadow */}
      <div
        aria-hidden="true"
        className="relative z-10 -mt-5 sm:-mt-6 flex items-center justify-center"
        style={{ perspective: "650px" }}
      >
        <div className="hero-pedestal-surface relative w-[200px] h-[54px] sm:w-[260px] sm:h-[66px] lg:w-[310px] lg:h-[76px] rounded-full border border-primary/35 transition-colors">
          <div className="absolute inset-1.5 rounded-full border border-primary/20" />
          <div className="hero-platform-shadow absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[56%] h-[42%] rounded-full blur-md bg-primary/30" />
        </div>
      </div>
    </div>
  );
}
