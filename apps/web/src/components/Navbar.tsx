"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, LogOut, Menu, X } from "lucide-react";
import { useWallet } from "./WalletProvider";
import { truncateAddress } from "@/lib/format";
import { DEMO_MODE, SIMULATED_LABEL } from "@/demo/seed";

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

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="pointer-events-none fixed left-0 right-0 top-4 z-50 px-4 lg:top-5">
      <nav
        data-testid="nav-pill"
        aria-label="Primary navigation"
        className="pointer-events-auto mx-auto w-full overflow-hidden rounded-[18px] lg:w-max lg:max-w-full"
        style={{ backgroundColor: "var(--nav-bg)", boxShadow: "var(--shadow-nav)" }}
      >
        <div className="flex items-center justify-between gap-2 p-2 pl-3 lg:gap-5">
        <Link
          href="/"
          className="flex min-h-[44px] items-center gap-2 whitespace-nowrap text-[17px] font-semibold tracking-[-0.02em]"
          style={{ color: "var(--ink)" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/sluice-mark.svg" alt="" width={32} height={32} className="h-8 w-8 shrink-0" />
          <span>Sluice</span>
          <span
            className="rounded-[7px] px-1.5 py-0.5 text-[11px] font-medium tracking-normal max-[359px]:hidden"
            style={{ backgroundColor: "var(--soft)", color: "var(--ink)" }}
          >
            Testnet
          </span>
        </Link>

        <div className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              data-testid={item.testId}
              aria-current={isActive(item.href) ? "page" : undefined}
              className="sluice-btn inline-flex min-h-[44px] items-center whitespace-nowrap rounded-[12px] px-2.5 text-[15px] font-medium"
              style={{ color: isActive(item.href) ? "var(--accent-text)" : "var(--ink)" }}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="nav-github-link"
            aria-label="View Sluice source code on GitHub"
            className="sluice-btn hidden h-11 w-11 items-center justify-center rounded-[12px] lg:inline-flex"
            style={{ color: "var(--ink)" }}
          >
            <GitHubMark className="h-[18px] w-[18px] shrink-0" />
          </a>
          {address ? (
            <>
              <span
                data-testid="nav-wallet-btn"
                className="tabular-nums inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-[14px] px-3 font-mono text-[12px] font-medium"
                style={{ backgroundColor: "var(--action-bg)", color: "var(--dark-ink)" }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--status-active-bg)" }}
                  aria-hidden="true"
                />
                {truncateAddress(address, 4, 4)}
              </span>
              <button
                type="button"
                onClick={() => void disconnect()}
                aria-label="Disconnect wallet"
                title="Disconnect wallet"
                className="sluice-btn inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[12px]"
                style={{ color: "var(--ink)" }}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void connect()}
              disabled={connecting}
              data-testid="nav-wallet-btn"
              className="sluice-btn inline-flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-[14px] px-3.5 text-[15px] font-medium disabled:opacity-65"
              style={{ backgroundColor: "var(--action-bg)", color: "var(--dark-ink)" }}
            >
              {connecting ? "Connecting…" : "Connect wallet"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[12px] lg:hidden"
            style={{ color: "var(--ink)" }}
          >
            {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        </div>
        {DEMO_MODE && (
          // Part of the fixed navbar, so that the label is in every screenshot and covers no content.
          <p
            data-testid="demo-mode-label"
            className="px-3 py-1 text-center text-[12px] font-medium leading-[18px]"
            style={{ background: "var(--status-degraded-bg)", color: "var(--status-degraded)" }}
          >
            {SIMULATED_LABEL}
          </p>
        )}
      </nav>

      {drawerOpen && (
        <div
          className="pointer-events-auto mx-auto mt-2 flex flex-col gap-1 rounded-[18px] p-2 lg:hidden"
          style={{ backgroundColor: "var(--nav-bg)", boxShadow: "var(--shadow-deep)" }}
        >
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              aria-current={isActive(item.href) ? "page" : undefined}
              className="flex min-h-[44px] items-center rounded-[12px] px-3.5 text-[15px] font-medium"
              style={{
                color: isActive(item.href) ? "var(--accent-text)" : "var(--ink)",
                backgroundColor: isActive(item.href) ? "var(--surface)" : "transparent",
              }}
            >
              {item.label}
            </Link>
          ))}
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setDrawerOpen(false)}
            data-testid="nav-github-link-mobile"
            className="flex min-h-[44px] items-center justify-between rounded-[12px] px-3.5 text-[15px] font-medium"
            style={{ color: "var(--ink)" }}
          >
            <span className="inline-flex items-center gap-2">
              <GitHubMark className="h-4 w-4 shrink-0" />
              <span>GitHub Source</span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      )}
    </header>
  );
}
