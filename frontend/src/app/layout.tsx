import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/features/auth/AuthContext";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ServiceWorkerRegister } from "@/components/providers/ServiceWorkerRegister";

const quicksandSans = localFont({
  src: [
    { path: "../../public/fonts/Quicksand-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../public/fonts/Quicksand-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../../public/fonts/Quicksand-Bold.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-sans",
});

const quicksandHeading = localFont({
  src: [
    { path: "../../public/fonts/Quicksand-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../public/fonts/Quicksand-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../../public/fonts/Quicksand-Bold.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-heading",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "MIND TRACE AI - Nền tảng Chăm sóc Sức khỏe Tâm trí Thông minh",
  description: "Hệ sinh thái theo dõi cảm xúc, sàng lọc tâm lý PHQ-9/GAD-7, kết nối chuyên gia và tự khám phá chiêm nghiệm với trí tuệ nhân tạo.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Mind Trace",
  },
  icons: {
    icon: [
      { url: "/branding/favicon.ico", sizes: "any" },
      { url: "/branding/favicon.png", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = cookies();
  const theme = cookieStore.get("mt_theme")?.value === "dark" ? "dark" : "light";

  return (
    <html
      lang="vi"
      data-theme={theme}
      suppressHydrationWarning
      className={`${theme === "dark" ? "dark " : ""}${quicksandSans.variable} ${quicksandHeading.variable}`}
    >
      <body className="bg-background text-foreground antialiased selection:bg-primary selection:text-white font-sans">
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
          <ServiceWorkerRegister />
        </QueryProvider>
      </body>
    </html>
  );
}
