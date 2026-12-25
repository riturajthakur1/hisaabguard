import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces, Geist_Mono } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PapaPay — Convince Papa Before You Pay",
  description:
    "X-ray Indian checkout dark patterns & No-Cost EMI GST traps, then survive a hands-free 3-turn Hinglish voice call with your Strict Indian Dad. Powered by 5 Sarvam AI products.",
  applicationName: "PapaPay",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-IN"
      className={`${fraunces.variable} ${dmSans.variable} ${geistMono.variable} min-h-full antialiased`}
    >
      <body className="min-h-dvh overflow-x-hidden bg-paper font-sans text-ink">
        {children}
      </body>
    </html>
  );
}
