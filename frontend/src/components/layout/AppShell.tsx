"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { MobileNav } from "@/components/layout/MobileNav";
import { SpaceProvider } from "@/components/layout/SpaceContext";
import { SpaceSwitcher } from "@/components/layout/SpaceSwitcher";
import { RealtimeNotificationToast } from "@/components/layout/RealtimeNotificationToast";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  return (
    <SpaceProvider>
      <div className="relative min-h-screen bg-canvas text-ink flex transition-colors duration-200 motion-reduce:transition-none">
        {/* Theme-aware soft ambient backdrop */}
        <div className="warm-daylight-bg" />

        {/* Desktop Fixed Sidebar */}
        <div className="hidden lg:block w-64 flex-shrink-0">
          <Sidebar />
        </div>

        {/* Mobile Navigation Drawer */}
        <MobileNav isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <Navbar onToggleMobileMenu={() => setMobileMenuOpen(true)} />
          <SpaceSwitcher />
          <main className="flex-1 p-3.5 sm:p-5 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:p-8 lg:pb-20 max-w-7xl w-full mx-auto relative z-10 overflow-x-clip">
            <div key={pathname} className="page-transition-enter w-full min-w-0">
              {children}
            </div>
          </main>
          <RealtimeNotificationToast />
        </div>
      </div>
    </SpaceProvider>
  );
}
