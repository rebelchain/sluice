"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Building2, Landmark, Lock, Pause, Play, UserRound } from "lucide-react";
import {
  FLOOR_PCT,
  SCENE_LAYOUT,
  SCENE_LENGTH,
  SCENE_STEPS,
  sceneAt,
  stepEnd,
  stepStart,
} from "./scene";
import { after } from "./PageParts";
import { ASSET_REGISTRY } from "./TokenIcon";

const LAYOUT_VARS = Object.fromEntries(
  (["wide", "narrow"] as const).flatMap((size) => {
    const l = SCENE_LAYOUT[size];
    return [
      [`--${size}-height`, `${l.height}px`],
      [`--${size}-cy`, `${l.centreY}px`],
      [`--${size}-side`, `calc(${l.sidePx}px + ${l.sideShare * 100}cqw)`],
      [`--${size}-vault`, `${l.vaultHalf * 2}px`],
      [`--${size}-usdc-y`, `${l.centreY + l.usdcY}px`],
      [`--${size}-usdc-drop`, `${l.usdcDrop}px`],
      [`--${size}-price-y`, `${l.priceY}px`],
      [`--${size}-issuer-y`, `${l.issuerY}px`],
    ];
  }),
) as CSSProperties;

const DESCRIPTION =
  "Animated example: a seller locks mockUSDY in the Sluice vault, the price falls until a buyer accepts, USDC goes from the buyer straight to the seller, and the vault locks when the issuer takes tokens back.";

/** A moving chip, centred on (x, y) by transform only. */
function chip(x: string, y: string, opacity: number): CSSProperties {
  return {
    transform: `translate(${x}, ${y}) translate(-50%, -50%)`,
    opacity,
    visibility: opacity < 0.01 ? "hidden" : "visible",
  };
}

export function HowItWorksScene() {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const [mounted, setMounted] = useState(false);
  const still = useRef(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still.current) {
      setPlaying(false);
      setTime(stepEnd(0));
    }
    setMounted(true);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.35,
    });
    if (stage.current) observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  // No frame is requested while the scene is paused or off screen.
  useEffect(() => {
    if (!playing || !visible) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const delta = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      setTime((t) => (t + delta) % SCENE_LENGTH);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, visible]);

  const scene = sceneAt(time);
  const { vault, price, rwa, usdc, opacity, hot, note, step } = scene;
  const dot = (price.discountPct - 0.5) / (FLOOR_PCT - 0.5);

  const jump = (index: number) => {
    setTime(still.current ? stepEnd(index) : stepStart(index));
    if (!still.current) setPlaying(true);
  };

  // mockUSDY: seller to the vault, then to the buyer, or up to the issuer.
  const rwaX = `calc(var(--side) + (50cqw - var(--side)) * ${rwa.toVault + rwa.toBuyer})`;
  const rwaY = `calc(var(--cy) + (84px - var(--cy)) * ${rwa.toIssuer})`;
  const usdcX = `calc(50cqw + (50cqw - var(--side)) * ${1 - 2 * usdc.progress})`;
  const usdcY = `calc(var(--usdc-y) + var(--usdc-drop) * ${2 * usdc.progress * (1 - usdc.progress)})`;

  // It enters after the heading of its section, so it is not yet seen when the scripts start.
  return (
    <div data-testid="home-how-it-works" className="sc sl-enter" style={{ ...LAYOUT_VARS, ...after(950) }} data-scrub="scene">
      <div className="sc-frame" ref={stage}>
        <div className="sc-stage" role="img" aria-label={DESCRIPTION} data-step={step + 1}>
          <span className="sc-lane sc-lane-main" style={{ opacity: opacity.lane }} />
          <svg className="sc-lane-usdc" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ opacity: opacity.usdcLane }}>
            <path d="M100 0 Q50 200 0 0" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="sc-lane sc-lane-claw" style={{ opacity: opacity.clawLane }} />

          <div className="sc-node sc-seller" data-hot={hot.seller || undefined} style={{ opacity: opacity.seller }}>
            <span className="sc-icon">
              <UserRound />
            </span>
            <b>Seller</b>
            <span className="sc-note" style={{ color: note.sellerPaid ? "var(--status-active)" : undefined }}>
              {note.seller}
            </span>
          </div>
          <div className="sc-node sc-buyer" data-hot={hot.buyer || undefined} style={{ opacity: opacity.buyer }}>
            <span className="sc-icon">
              <Landmark />
            </span>
            <b>Buyer</b>
            <span className="sc-note">{note.buyer}</span>
          </div>
          <div className="sc-issuer" style={{ opacity: opacity.issuer, visibility: opacity.issuer < 0.01 ? "hidden" : "visible" }}>
            <span className="sc-icon">
              <Building2 />
            </span>
            <span>
              <b>Issuer</b>
              <span className="sc-note">{note.issuer}</span>
            </span>
          </div>

          <div className="sc-vault" data-under={vault.under || undefined}>
            <span className="sc-vault-ring" />
            <span className="sc-vault-core">
              <span className="sc-vault-level" style={{ transform: `scaleY(${vault.level})` }} />
            </span>
            <span className="sc-vault-number">
              {vault.value}
              <small>{vault.note}</small>
            </span>
            <span className="sc-shutter sc-shutter-top" style={{ transform: `translateY(${-100 * (1 - vault.lock)}%)` }} />
            <span className="sc-shutter sc-shutter-bottom" style={{ transform: `translateY(${100 * (1 - vault.lock)}%)` }} />
            <span
              className="sc-vault-lock"
              style={{ opacity: Math.max(0, vault.lock * 4 - 3), transform: `scale(${0.7 + 0.3 * vault.lock})` }}
            >
              <Lock />
            </span>
          </div>

          <div className="sc-price" style={{ opacity: price.opacity, visibility: price.opacity < 0.01 ? "hidden" : "visible" }}>
            <p>
              <span>Price now</span>
              <b>{price.usdc} USDC</b>
            </p>
            <svg viewBox="0 0 220 54" width="100%">
              <path d="M4 6 216 48V54H4Z" fill="var(--accent)" opacity="0.13" />
              <path d="M4 6 216 48" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
              <circle cx="4" cy="6" r="6" fill="var(--ink)" style={{ transform: `translate(${212 * dot}px, ${42 * dot}px)` }} />
            </svg>
            <p className="sc-price-scale">
              <span>{price.discountPct.toFixed(2)}% off</span>
              <span>stops at {FLOOR_PCT}% off</span>
            </p>
          </div>

          <span className="sc-token sc-token-rwa" style={chip(rwaX, rwaY, rwa.opacity)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ASSET_REGISTRY.usdy.src} alt="" />
            {rwa.amount}
          </span>
          <span className="sc-token" style={chip(usdcX, usdcY, usdc.opacity)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ASSET_REGISTRY.usdc.src} alt="" />
            {usdc.amount}
          </span>

          <p className="sc-caption">{scene.caption}</p>
        </div>
        {mounted && (
          <button
            type="button"
            className="sc-pause"
            aria-label={playing ? "Pause animation" : "Play animation"}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
        )}
      </div>

      <ol className="sc-steps">
        {SCENE_STEPS.map((item, index) => (
          <li key={item.title} data-reveal="row">
            <button type="button" aria-current={index === step ? "step" : undefined} onClick={() => jump(index)}>
              <span className="sc-bar">
                <span style={{ transform: `scaleX(${index < step ? 1 : index === step ? scene.progress : 0})` }} />
              </span>
              <b>{item.title}</b>
              <span>{item.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
