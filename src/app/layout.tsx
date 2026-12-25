import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PapaPay — Convince Papa Before You Pay",
  description:
    "X-ray Indian checkout dark patterns & No-Cost EMI GST traps, then survive a live 3-turn Hinglish voice cross-examination with your Strict Indian Dad. Powered by 5 Sarvam AI products.",
  applicationName: "PapaPay",
};

export const viewport: Viewport = {
  themeColor: "#f4efe4",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-IN"
      className={`${geistSans.variable} ${geistMono.variable} min-h-full antialiased`}
    >
      <body className="min-h-dvh bg-paper font-sans text-ink">
        <div aria-hidden="true" className="hg-backdrop pointer-events-none fixed inset-0 -z-10" />
        {children}
      </body>
    </html>
  );
}
