import type { Metadata } from "next";
import { Inter, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { DEFAULT_LOCALE, LOCALE_META } from "@/lib/i18n/locale";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

/*
  IBM Plex Sans Arabic, not Cairo.

  Cairo is a good face and was the wrong one for this. It is close to
  monoline -- the thick and thin of every stroke are nearly equal -- so
  a heading set in it at 28px and a label set in it at 13px differ only
  in size, and a screen built from the two reads as one flat grey block.
  That flatness is most of what made this app feel switched off.

  Plex Arabic has real stroke contrast and a weight range that separates
  properly: its 600 is visibly heavier than its 400 rather than slightly
  darker. Headings can therefore carry a screen on their own, which is
  what the whole type scale below depends on. It is also the sibling of
  the Latin Plex, so Arabic and the English that appears beside it --
  times, file numbers, e-mail addresses -- sit on the same rhythm.

  The weights are listed because this family is not variable: asking for
  one that is not here silently falls back to the browser's own Arabic
  face, which is the flat look all over again.
*/
const arabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-arabic-face",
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
      className={`${inter.variable} ${arabic.variable}`}
    >
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
