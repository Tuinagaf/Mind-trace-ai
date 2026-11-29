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

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<"light" | "dark">(readThemeFromCookie);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const initial = readThemeFromCookie();
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", next);
      document.cookie = `mt_theme=${next}; path=/; max-age=31536000; SameSite=Lax`;
    }
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={COPY_VI.theme.toggleLabel}
      className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
    >
      {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}
