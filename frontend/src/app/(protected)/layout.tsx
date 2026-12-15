"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { consumeExplicitLogout, useAuth } from "@/features/auth/AuthContext";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") {
      if (consumeExplicitLogout()) {
        router.replace("/login");
        return;
      }
      if (typeof window !== "undefined") {
        const nextPath = `${window.location.pathname}${window.location.search}`;
        if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("/login")) {
          router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
          return;
        }
      }
      router.replace("/login");
    }
  }, [status, router]);

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4 animate-pulse">
          <div className="h-6 w-2/3 rounded-lg bg-surface-muted" />
          <div className="h-32 w-full rounded-2xl bg-surface-raised" />
          <div className="h-24 w-full rounded-2xl bg-surface-raised" />
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return null;
  }

  return <AppShell>{children}</AppShell>;
}
