"use client";

import { useState } from "react";
import { ArrowUpRight, Play } from "lucide-react";
import { TokenIcon } from "./TokenIcon";

const YOUTUBE_VIDEO_ID = "YN8mNa0HR9g";
const YOUTUBE_WATCH_URL = `https://youtu.be/${YOUTUBE_VIDEO_ID}`;
const YOUTUBE_EMBED_URL = `https://www.youtube-nocookie.com/embed/${YOUTUBE_VIDEO_ID}?autoplay=1&rel=0`;

const CHAPTERS = [
  { time: "00:00", label: "Exit Trap (-10.3%)" },
  { time: "00:23", label: "1-Tx Dutch Auction" },
  { time: "00:48", label: "Live /judge Stages" },
  { time: "01:14", label: "SAC Clawback Lock" },
] as const;

const POSTER_PILLARS = [
  {
    step: "ACT 01",
    metric: "-10.3% → 0.50%",
    title: "Dutch Auction Exit",
    detail: "Saves ~$11,284 on 100k USDY vs. thin AMM pools",
  },
  {
    step: "ACT 02",
    metric: "≤ 150 bps",
    title: "Dual-Oracle Guard",
    detail: "Reflector 14dp + Chainlink 18dp cross-checked",
  },
  {
    step: "ACT 03",
    metric: "1-Block Lock",
    title: "SAC Clawback Circuit Breaker",
    detail: "Live Stage 01–04 Soroban Testnet execution",
  },
] as const;

export function DemoVideoSection() {
  const [playing, setPlaying] = useState(false);

  return (
    <section
      aria-label="Sluice 2-minute walkthrough video"
      data-testid="home-demo-video-section"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="sluice-tick" aria-hidden="true" />
            <span className="sluice-eyebrow">2m 10s Product Walkthrough · 1080p60</span>
          </div>
          <h2
            className="mt-2 text-[clamp(1.4rem,2.3vw,1.95rem)] font-medium leading-[1.12] tracking-[-0.025em]"
            style={{ color: "var(--ink)" }}
          >
            Watch live 1-tx settlement &amp; clawback auto-freeze on Testnet.
          </h2>
        </div>

        <a
          href={YOUTUBE_WATCH_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="home-demo-video-external"
          className="sluice-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium"
          style={{
            backgroundColor: "var(--surface)",
            color: "var(--ink)",
            border: "1px solid var(--line-strong)",
          }}
        >
          <span>Watch on YouTube</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div
        className="rounded-[14px] p-2.5 sm:p-3.5 space-y-2.5"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--line-strong)",
          boxShadow: "var(--shadow-deep)",
        }}
      >
        {/* Top architectural bezel metadata bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1.5 pt-0.5">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/sluice-mark.svg"
              alt=""
              width={18}
              height={18}
              className="h-[18px] w-[18px] rounded-[4px] shrink-0"
            />
            <span className="text-[12.5px] font-medium" style={{ color: "var(--ink)" }}>
              Sluice Demo Walkthrough
            </span>
            <span
              className="tabular-nums rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium"
              style={{
                backgroundColor: "var(--canvas)",
                color: "var(--ink-dim)",
                border: "1px solid var(--line)",
              }}
            >
              02:10 · Testnet P30
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2">
            {CHAPTERS.map((ch) => (
              <span
                key={ch.time}
                className="tabular-nums inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px]"
                style={{
                  backgroundColor: "var(--canvas)",
                  color: "var(--ink-secondary)",
                  border: "1px solid var(--line)",
                }}
              >
                <span className="font-mono font-medium" style={{ color: "var(--accent-text)" }}>
                  {ch.time}
                </span>
                <span>{ch.label}</span>
              </span>
            ))}
          </div>
        </div>

        {/* 16:9 player viewport. On phones the poster is taller than 16:9, so it sets the height. */}
        <div
          className={`relative w-full overflow-hidden rounded-[10px] ${playing ? "aspect-video" : "sm:aspect-video"}`}
          style={{
            backgroundColor: "var(--canvas)",
            border: "1px solid var(--line)",
          }}
        >
          {playing ? (
            <iframe
              data-testid="home-demo-video-iframe"
              src={YOUTUBE_EMBED_URL}
              title="Sluice — 24/7 Instant RWA Exit & SAC Clawback Safety Lock Demo"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              data-testid="home-demo-video-play"
              aria-label="Play Sluice 2 minute 10 second demo video"
              className="sluice-btn group relative block w-full cursor-pointer overflow-hidden p-0 text-left sm:h-full"
              style={{ backgroundColor: "var(--canvas)" }}
            >
              {/* Deterministic Warm Limestone 1px architectural grid */}
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <defs>
                  <pattern
                    id="sluice-video-grid"
                    width="56"
                    height="56"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 56 0 L 0 0 0 56"
                      fill="none"
                      stroke="var(--line-subtle)"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#sluice-video-grid)" />
              </svg>

              {/* Soft warm terracotta radial focal glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(ellipse at 50% 44%, rgba(168, 98, 64, 0.16) 0%, rgba(168, 98, 64, 0.04) 45%, transparent 75%)",
                }}
              />

              {/* Centered Editorial Poster Composition */}
              <div className="relative z-10 flex w-full flex-col justify-between p-4 max-sm:gap-4 sm:h-full sm:p-7 lg:p-9">
                {/* Top strip inside poster */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11.5px] font-medium"
                    style={{
                      backgroundColor: "var(--surface)",
                      color: "var(--ink)",
                      border: "1px solid var(--line-strong)",
                    }}
                  >
                    <TokenIcon asset="sluice" size="xs" />
                    <span>Sluice · Stellar Soroban Protocol 30</span>
                  </div>

                  <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                    style={{
                      backgroundColor: "var(--surface)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <TokenIcon asset="usdy" size="xs" roundedFull />
                    <TokenIcon asset="usdc" size="xs" roundedFull />
                    <TokenIcon asset="reflector" size="xs" roundedFull />
                    <TokenIcon asset="chainlink" size="xs" />
                    <span className="ml-1 font-mono text-[11px]" style={{ color: "var(--ink-dim)" }}>
                      6 Verified Contracts
                    </span>
                  </div>
                </div>

                {/* Center: Headline + Primary Tactile Play Pill */}
                <div className="my-auto flex flex-col items-center text-center space-y-4 sm:space-y-5">
                  <div className="space-y-1.5 max-w-[36rem] px-2">
                    <p
                      className="font-mono text-[11px] uppercase tracking-[0.18em]"
                      style={{ color: "var(--accent-text)" }}
                    >
                      Full Live Testnet Demo · 1920×1080 @60fps
                    </p>
                    <p
                      className="text-[clamp(1.25rem,2.6vw,2.15rem)] font-medium leading-[1.12] tracking-[-0.025em]"
                      style={{ color: "var(--ink)" }}
                    >
                      24/7 T+0 RWA Exits. Clawback-Safe by Design.
                    </p>
                  </div>

                  <span
                    className="inline-flex min-h-[54px] items-center gap-3 rounded-full py-2.5 pl-2.5 pr-6 text-[14.5px] font-medium"
                    style={{
                      backgroundColor: "var(--action-bg)",
                      color: "var(--dark-ink)",
                      border: "1px solid var(--line-strong)",
                      boxShadow: "var(--shadow-deep)",
                    }}
                  >
                    <span
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full shrink-0"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      <Play className="h-4 w-4 fill-current translate-x-[1px]" aria-hidden="true" />
                    </span>
                    <span>Play Walkthrough (2:10)</span>
                  </span>
                </div>

                {/* Bottom: 3-Act Architectural Summary Cards (desktop/tablet) + mobile status bar */}
                <div>
                  <div className="hidden md:grid grid-cols-3 gap-3">
                    {POSTER_PILLARS.map((item) => (
                      <div
                        key={item.step}
                        className="rounded-[10px] px-3.5 py-2.5"
                        style={{
                          backgroundColor: "var(--surface)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="font-mono text-[10px] font-semibold tracking-[0.14em]"
                            style={{ color: "var(--ink-dim)" }}
                          >
                            {item.step}
                          </span>
                          <span
                            className="tabular-nums font-mono text-[11px] font-semibold"
                            style={{ color: "var(--accent-text)" }}
                          >
                            {item.metric}
                          </span>
                        </div>
                        <p
                          className="mt-1 text-[13px] font-medium truncate"
                          style={{ color: "var(--ink)" }}
                        >
                          {item.title}
                        </p>
                        <p
                          className="text-[11.5px] truncate"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {item.detail}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex md:hidden items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-medium"
                      style={{
                        backgroundColor: "var(--surface)",
                        color: "var(--ink)",
                        border: "1px solid var(--line-strong)",
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: "var(--status-active)" }}
                      />
                      <span>Stages 01–04 Live · Zero Wallet</span>
                    </span>
                    <span
                      className="font-mono text-[11px]"
                      style={{ color: "var(--ink-dim)" }}
                    >
                      youtu.be/YN8mNa0HR9g
                    </span>
                  </div>
                </div>
              </div>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
