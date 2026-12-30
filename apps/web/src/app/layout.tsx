import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { DEMO_MODE } from "@/demo/seed";
import { Footer } from "@/components/Footer";
import { MotionLayer } from "@/components/MotionLayer";
import { Navbar } from "@/components/Navbar";
import { WalletProvider } from "@/components/WalletProvider";

// Bundled with the app, so that a build does not depend on Google Fonts. See ASSETS.md.
const interTight = localFont({
  src: "./fonts/inter-tight-latin.woff2",
  weight: "300 600",
  variable: "--font-inter-tight",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  weight: "400 500",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Sluice — Weekend T+0 RWA Exit Desk",
  description:
    "Compliant Dutch Auction RWA settlement and SAC clawback circuit breaker on Stellar Soroban Protocol 30.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${interTight.variable} ${jetbrainsMono.variable}`}
    >
      <body className={`min-h-screen ${DEMO_MODE ? "sl-demo" : ""}`}>
        <WalletProvider>
          <Navbar />
          <main className="overflow-x-clip pt-[var(--nav-space)] pb-16">{children}</main>
          <Footer />
          <MotionLayer />
        </WalletProvider>
      </body>
    </html>
  );
}
