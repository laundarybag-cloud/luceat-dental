import type { Metadata } from "next";
import { Inter, Cairo } from "next/font/google";
import "./globals.css";
import { DEFAULT_LOCALE, LOCALE_META } from "@/lib/i18n/locale";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Luceat Dental",
  description:
    "Premium practice management for modern dental clinics: scheduling, patients, clinical records, billing and an AI patient assistant.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // The server has no way to know a returning visitor's choice, so it
    // renders the default and `restoreLocale` corrects it before paint.
    // Hard-coding en/ltr here while the default was Arabic would have
    // shipped one frame of left-to-right English to every patient.
    <html
      lang={DEFAULT_LOCALE}
      dir={LOCALE_META[DEFAULT_LOCALE].dir}
      className={`${inter.variable} ${cairo.variable}`}
    >
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
