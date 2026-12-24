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
  title: "HisaabGuard — Voice-first UPI spend guardian",
  description:
    "Speak your expenses in Hinglish or any Indian language. Saaras transcribes, Sarvam 105B structures, and HisaabGuard keeps your UPI ledger honest.",
  applicationName: "HisaabGuard",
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
