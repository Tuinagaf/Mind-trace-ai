"use client";

import React, { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { MobileNav } from "@/components/layout/MobileNav";
import { SpaceProvider } from "@/components/layout/SpaceContext";
import { SpaceSwitcher } from "@/components/layout/SpaceSwitcher";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <SpaceProvider>
      <div className="relative min-h-screen bg-canvas text-ink flex">
        {/* Ambient background */}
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
          <main className="flex-1 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:p-8 max-w-7xl w-full mx-auto relative z-10 overflow-x-hidden">
            {children}
          </main>
        </div>
      </div>
    </SpaceProvider>
  );
}
