"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, LogOut, Menu, Wallet, X } from "lucide-react";
import { useWallet } from "./WalletProvider";
import { truncateAddress } from "@/lib/format";

const GITHUB_REPO_URL = "https://github.com/rebelchain/sluice";

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 0.5C5.37 0.5 0 5.87 0 12.5c0 5.3 3.438 9.8 8.205 11.387.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.84 1.237 1.84 1.237 1.07 1.835 2.809 1.305 3.495.998.108-.776.418-1.305.762-1.605-2.665-.305-5.467-1.332-5.467-5.93 0-1.31.468-2.382 1.235-3.222-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23a11.5 11.5 0 0 1 3.004-.404c1.019.005 2.046.138 3.004.404 2.291-1.552 3.297-1.23 3.297-1.23.654 1.652.243 2.873.12 3.176.77.84 1.233 1.912 1.233 3.222 0 4.61-2.807 5.622-5.48 5.921.43.372.814 1.103.814 2.222 0 1.606-.014 2.901-.014 3.296 0 .322.216.694.825.576C20.565 22.296 24 17.798 24 12.5 24 5.87 18.627 0.5 12 0.5Z" />
    </svg>
  );
}

const NAV_LINKS = [
  { href: "/", label: "Overview", testId: "nav-link-home" },
  { href: "/app", label: "Exit Desk", testId: "nav-link-app" },
  { href: "/judge", label: "Judge Tour", testId: "nav-link-judge" },
  { href: "/stats", label: "Reserves", testId: "nav-link-stats" },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { address, connecting, connect, disconnect } = useWallet();

  return (
    <header className="fixed top-4 left-0 right-0 z-50 px-4 sm:px-6 pointer-events-none">
      <nav
        data-testid="nav-pill"
        aria-label="Primary navigation"
        className="pointer-events-auto mx-auto flex max-w-[1060px] items-center justify-between gap-3 rounded-full px-4 py-2 sm:px-5"
        style={{
          backgroundColor: "var(--nav-bg)",
          boxShadow: "var(--shadow-deep)",
          border: "1px solid var(--line-strong)",
        }}
      >
        {/* Left: Brand + persistent network badge */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/"
            className="flex min-h-[44px] md:min-h-0 items-center gap-2 text-[15px] font-medium tracking-[-0.02em] whitespace-nowrap"
            style={{ color: "var(--nav-ink)" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/sluice-mark.svg"
              alt=""
              width={20}
              height={20}
              className="h-5 w-5 rounded-[5px] shrink-0"
            />
            <span>Sluice</span>
          </Link>
          <span
            className="tabular-nums inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.12em] uppercase whitespace-nowrap"
            style={{
              backgroundColor: "var(--nav-chip-bg)",
              color: "var(--nav-ink-muted)",
              border: "1px solid rgba(242, 238, 232, 0.14)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/protocols/stellar.svg"
              alt=""
              width={11}
              height={11}
              className="h-[11px] w-[11px] shrink-0"
            />
            <span>TESTNET · P30</span>
          </span>
        </div>

        {/* Center: Desktop route links */}
        <div className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-testid={item.testId}
                className="sluice-btn rounded-full px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap"
                style={{
                  color: active ? "var(--nav-ink)" : "var(--nav-ink-muted)",
                  backgroundColor: active ? "rgba(242, 238, 232, 0.1)" : "transparent",
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        {/* Right: GitHub source link + Single solid pill CTA (Stellar Wallets Kit) */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="nav-github-link"
            aria-label="View Sluice source code on GitHub"
            className="sluice-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap"
            style={{
              backgroundColor: "rgba(242, 238, 232, 0.08)",
              color: "var(--nav-ink)",
              border: "1px solid rgba(242, 238, 232, 0.16)",
            }}
          >
            <GitHubMark className="h-3.5 w-3.5 shrink-0" />
            <span>GitHub</span>
          </a>
          {address ? (
            <>
              <span
                data-testid="nav-wallet-btn"
                className="tabular-nums inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[12px] font-medium whitespace-nowrap"
                style={{
                  backgroundColor: "var(--nav-cta-bg)",
                  color: "var(--nav-cta-ink)",
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--status-active)" }}
                  aria-hidden="true"
                />
                {truncateAddress(address, 5, 4)}
              </span>
              <button
                type="button"
                onClick={() => void disconnect()}
                aria-label="Disconnect wallet"
                title="Disconnect wallet"
                className="sluice-btn inline-flex h-8 w-8 items-center justify-center rounded-full cursor-pointer"
                style={{
                  backgroundColor: "rgba(242, 238, 232, 0.12)",
                  color: "var(--nav-ink)",
                }}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void connect()}
              disabled={connecting}
              data-testid="nav-wallet-btn"
              className="sluice-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-65"
              style={{
                backgroundColor: "var(--nav-cta-bg)",
                color: "var(--nav-cta-ink)",
              }}
            >
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{connecting ? "Connecting…" : "Connect Wallet"}</span>
            </button>
          )}
        </div>

        {/* Mobile menu toggle (>= 44x44px touch target) */}
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
          className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
          style={{ color: "var(--nav-ink)" }}
        >
          {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div
          className="pointer-events-auto mx-auto mt-2 max-w-[1060px] rounded-[14px] p-3 md:hidden"
          style={{
            backgroundColor: "var(--nav-bg)",
            boxShadow: "var(--shadow-deep)",
            border: "1px solid var(--line-strong)",
          }}
        >
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setDrawerOpen(false)}
                  className="flex min-h-[44px] items-center justify-between rounded-[10px] px-3.5 text-[14px] font-medium"
                  style={{
                    color: active ? "var(--nav-ink)" : "var(--nav-ink-muted)",
                    backgroundColor: active ? "rgba(242, 238, 232, 0.1)" : "transparent",
                  }}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                </Link>
              );
            })}

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDrawerOpen(false)}
              data-testid="nav-github-link-mobile"
              className="flex min-h-[44px] items-center justify-between rounded-[10px] px-3.5 text-[14px] font-medium"
              style={{
                color: "var(--nav-ink-muted)",
              }}
            >
              <span className="inline-flex items-center gap-2">
                <GitHubMark className="h-4 w-4 shrink-0" />
                <span>GitHub Source</span>
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>

            {address ? (
              <div className="mt-2 flex items-center gap-2">
                <span
                  className="tabular-nums flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full px-4 font-mono text-[13px] font-medium"
                  style={{
                    backgroundColor: "var(--nav-cta-bg)",
                    color: "var(--nav-cta-ink)",
                  }}
                >
                  {truncateAddress(address, 6, 4)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void disconnect();
                    setDrawerOpen(false);
                  }}
                  aria-label="Disconnect wallet"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full cursor-pointer"
                  style={{
                    backgroundColor: "rgba(242, 238, 232, 0.14)",
                    color: "var(--nav-ink)",
                  }}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  void connect();
                }}
                disabled={connecting}
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 text-[13px] font-medium cursor-pointer disabled:opacity-65"
                style={{
                  backgroundColor: "var(--nav-cta-bg)",
                  color: "var(--nav-cta-ink)",
                }}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <span>{connecting ? "Connecting…" : "Connect Wallet"}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
