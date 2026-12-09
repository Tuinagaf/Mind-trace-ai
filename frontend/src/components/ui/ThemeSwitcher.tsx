"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { COPY_VI } from "../../../../shared/copy/vi";

export function parseThemeCookie(cookieHeader?: string): "light" | "dark" {
  if (!cookieHeader) return "light";
  const match = cookieHeader.split(";").find((c) => c.trim().startsWith("mt_theme="));
  const saved = match?.split("=")[1]?.trim();
  return saved === "dark" ? "dark" : "light";
}

function readThemeFromCookie(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  return parseThemeCookie(document.cookie);
}

function applyThemeToDocument(mode: "light" | "dark") {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", mode);
  document.documentElement.classList.toggle("dark", mode === "dark");
}

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<"light" | "dark">(readThemeFromCookie);

  useEffect(() => {
    const initial = readThemeFromCookie();
    setTheme(initial);
    applyThemeToDocument(initial);
  }, []);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    applyThemeToDocument(next);
    if (typeof document !== "undefined") {
      document.cookie = `mt_theme=${next}; path=/; max-age=31536000; SameSite=Lax`;
    }
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={COPY_VI.theme.toggleLabel}
      title={COPY_VI.theme.toggleLabel}
      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--text-primary)] hover:bg-[var(--sage-soft)] hover:border-[var(--primary)]/40 text-xs font-semibold transition-all duration-200 motion-reduce:transition-none shadow-sm"
    >
      {theme === "dark" ? (
        <Moon className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
      ) : (
        <Sun className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{theme === "dark" ? "Tối" : "Sáng"}</span>
    </button>
  );
}
