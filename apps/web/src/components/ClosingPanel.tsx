"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Lines } from "./Lines";

/** The Sluice mark as four large rings: they close once, when the panel comes into view. */
export function ClosingPanel({ text }: { text: string }) {
  // Closed unless the script is there to open them first, so that nothing is missing without it.
  const [state, setState] = useState<"closed" | "open" | "closing">("closed");
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !panel.current) return;
    setState("open");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setState("closing");
        observer.disconnect();
      },
      { threshold: 0.25 },
    );
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={panel} aria-label="Try the live demo" className="sl-end" data-rings={state} data-scrub="end">
      <div aria-hidden="true" className="sl-end-glow" />
      <svg aria-hidden="true" className="sl-end-art" data-end-art viewBox="0 0 780 780" fill="none">
        <defs>
          <linearGradient id="sl-end-core" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#D98A5C" />
            <stop offset="1" stopColor="#8C4A2B" />
          </linearGradient>
        </defs>
        <rect x="40" y="40" width="700" height="700" rx="170" stroke="#5A493D" strokeWidth="2" />
        <rect x="120" y="120" width="540" height="540" rx="132" stroke="#7A5C49" strokeWidth="16" />
        <rect x="205" y="205" width="370" height="370" rx="92" fill="var(--dark)" stroke="#A07055" strokeWidth="30" />
        <rect x="287" y="287" width="206" height="206" rx="52" fill="url(#sl-end-core)" />
      </svg>
      <div aria-hidden="true" className="sl-end-grain" />
      <div className="sl-wrap sl-end-text">
        <h2 className="t-h2" data-reveal="lines">
          <Lines lines={["Break the vault.", "Watch it lock."]} />
        </h2>
        <p className="t-lead">{text}</p>
        <Link href="/judge" className="sluice-btn sl-btn" style={{ background: "var(--dark-ink)", color: "var(--ink)" }}>
          Try the live demo
        </Link>
      </div>
    </section>
  );
}
