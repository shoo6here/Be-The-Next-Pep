import type { Metadata } from "next";
import { Oswald, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import ConditionalSidebar from "@/components/ConditionalSidebar";
import TopBar from "@/components/TopBar";

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-oswald",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

const jbmono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jbmono",
});

export const metadata: Metadata = {
  title: "BeTheNextPep — 남아공전 리벤지 시뮬레이션",
  description:
    "2026 북중미 월드컵 대한민국 vs 남아공전 전술을 직접 재구성하고 시뮬레이션하는 감독 체험 서비스",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" className={`${oswald.variable} ${inter.variable} ${jbmono.variable}`} suppressHydrationWarning>
      <body>
        <div className="flex min-h-screen">
          <ConditionalSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <main className="flex-1 bg-pitch-ink bg-pitch-grid">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
