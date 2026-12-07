import type { Metadata, Viewport } from "next";
import { Archivo_Black, Inter } from "next/font/google";
import localFont from "next/font/local";
import FooterBlock from "@/components/ui/footer-4";
import { StepperHeader } from "@/components/StepperHeader";
import "./globals.css";

// hrbridge.in mirror: Inter body + Archivo Black display, self-hosted at
// build time by next/font — no Google Fonts request ever leaves the browser.
const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const display = Archivo_Black({
  weight: ["400"],
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});
// Self-hosted subset of Material Symbols Rounded (15 ligatures, see
// components/Icon.tsx). No Google Fonts request ever leaves the browser.
const symbols = localFont({
  src: "./fonts/material-symbols-rounded-subset.woff2",
  variable: "--font-symbols",
  display: "swap",
  weight: "100 700",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001"),
  title: "HRBridge Studio: ATS resume builder",
  description: "HRBridge corporate resume studio: score against any JD, get AI guidance, and export in board-ready formats.",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#F0F5FA",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${sans.variable} ${display.variable} ${symbols.variable}`}>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <div aria-hidden="true" className="grain" />
        <StepperHeader />
        <main id="main-content" className="mx-auto max-w-6xl px-4 pt-10 pb-24 sm:px-6">{children}</main>
        <FooterBlock />
      </body>
    </html>
  );
}
