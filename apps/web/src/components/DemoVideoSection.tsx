"use client";

import { useState } from "react";
import { ArrowUpRight, Play } from "lucide-react";
import { YOUTUBE_VIDEO_ID, YOUTUBE_WATCH_URL } from "./links";

const YOUTUBE_EMBED_URL = `https://www.youtube-nocookie.com/embed/${YOUTUBE_VIDEO_ID}?autoplay=1&rel=0`;

const CHAPTERS = [
  { time: "0:00", label: "The problem" },
  { time: "0:17", label: "The price drops" },
  { time: "0:31", label: "The vault locks" },
  { time: "0:53", label: "On Testnet" },
  { time: "1:10", label: "Today" },
] as const;

export function DemoVideoSection() {
  const [playing, setPlaying] = useState(false);

  return (
    <section
      aria-label="Sluice demo film"
      data-testid="home-demo-video-section"
      className="space-y-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="sl-tag" data-reveal="rise">
            <span>Video</span>
            <span>1m 21s film · 1080p60</span>
          </p>
          <h2 className="t-h2 mt-[18px] max-w-[820px]" data-reveal="rise">
            See the vault lock when the issuer takes tokens back.
          </h2>
        </div>

        <a
          href={YOUTUBE_WATCH_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="home-demo-video-external"
          className="sluice-btn sl-btn sl-btn-soft"
        >
          <span>Watch on YouTube</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div
        data-scrub="video"
        className="space-y-2.5 rounded-[28px] p-2.5 sm:p-4"
        style={{ backgroundColor: "var(--surface)" }}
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
              Sluice demo film
            </span>
            <span
              className="tabular-nums rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium"
              style={{
                backgroundColor: "var(--canvas)",
                color: "var(--ink-dim)",
                border: "1px solid var(--line)",
              }}
            >
              1:21 · Testnet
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

        {/* 16:9 player viewport */}
        <div
          className="relative aspect-video w-full overflow-hidden rounded-[18px]"
          style={{
            backgroundColor: "var(--canvas)",
            border: "1px solid var(--line)",
          }}
        >
          {playing ? (
            <iframe
              data-testid="home-demo-video-iframe"
              src={YOUTUBE_EMBED_URL}
              title="Sluice demo film"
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
              className="sluice-btn group relative block h-full w-full cursor-pointer overflow-hidden p-0 text-left"
              style={{ backgroundColor: "var(--dark)" }}
            >
              {/* A frame of the film itself. The play button sits between the vault and the words. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/video/demo-poster.webp"
                alt="A frame of the film: the vault is locked, two tokens are missing, no trade goes through."
                width={1600}
                height={900}
                loading="lazy"
                decoding="async"
                className="block h-full w-full object-cover"
              />
              <span
                className="absolute bottom-3 left-1/2 inline-flex min-h-[44px] -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full py-1.5 pl-1.5 pr-5 text-[14px] font-medium sm:bottom-8 sm:min-h-[54px] sm:gap-3 sm:py-2.5 sm:pl-2.5 sm:pr-6 sm:text-[14.5px]"
                style={{ backgroundColor: "var(--surface)", color: "var(--ink)", boxShadow: "var(--shadow-deep)" }}
              >
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full sm:h-9 sm:w-9"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                >
                  <Play className="h-4 w-4 translate-x-[1px] fill-current" aria-hidden="true" />
                </span>
                <span>Play film (1:21)</span>
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
