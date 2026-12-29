import type { Metadata } from "next";
import { Inter_Tight, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { DEMO_MODE, SIMULATED_LABEL } from "@/demo/seed";
import { Navbar } from "@/components/Navbar";
import { StatusBadge } from "@/components/StatusBadge";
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
      <body className="min-h-screen">
        <WalletProvider>
          <Navbar />
          <main className="pt-[100px] pb-16">{children}</main>
          {DEMO_MODE && (
            // Fixed, so that the label is in every screenshot at every scroll position.
            <aside aria-label="Demo mode" className="pointer-events-none fixed bottom-4 left-4 z-50">
              <StatusBadge variant="degraded" label={SIMULATED_LABEL} testId="demo-mode-label" />
            </aside>
          )}
        </WalletProvider>
      </body>
    </html>
  );
}
