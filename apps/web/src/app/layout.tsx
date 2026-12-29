import type { Metadata } from "next";
import { Inter_Tight, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { DEMO_MODE } from "@/demo/seed";
import { Footer } from "@/components/Footer";
import { MotionLayer } from "@/components/MotionLayer";
import { Navbar } from "@/components/Navbar";
import { WalletProvider } from "@/components/WalletProvider";

const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-inter-tight",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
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
