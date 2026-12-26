import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { ONLINE_DEMO } from "@/lib/types";
import "./globals.css";

const font = Onest({ subsets: ["cyrillic", "cyrillic-ext", "latin"], variable: "--font" });

export const metadata: Metadata = {
  // Invented drivers must not turn up in search results.
  robots: ONLINE_DEMO ? { index: false } : undefined,
  title: ONLINE_DEMO ? "TeeverHub (туршилтын хувилбар)" : "TeeverHub: ойрхон сул ачааны машин",
  description: "Улаанбаатарт яг одоо сул байгаа портер, бонго, амжиргааг газрын зургаас олж, жолооч руу шууд залгаарай.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", colorScheme: "light", themeColor: "#1d4fc4" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="mn" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
