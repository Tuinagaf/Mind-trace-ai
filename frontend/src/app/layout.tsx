import type { Metadata, Viewport } from "next";
import { Quicksand } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/features/auth/AuthContext";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ServiceWorkerRegister } from "@/components/providers/ServiceWorkerRegister";

const quicksandSans = Quicksand({
  subsets: ["vietnamese", "latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

const quicksandHeading = Quicksand({
  subsets: ["vietnamese", "latin"],
  weight: ["500", "600", "700"],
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
    apple: "/icons/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`${quicksandSans.variable} ${quicksandHeading.variable}`}>
      <body className="bg-background text-foreground antialiased selection:bg-primary selection:text-white font-sans">
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
          <ServiceWorkerRegister />
        </QueryProvider>
      </body>
    </html>
  );
}
