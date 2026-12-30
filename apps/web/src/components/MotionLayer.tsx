"use client";

// Everything on the page that moves with the scroll. Markup says what moves:
//   data-reveal   shown once, when it comes into view (card, row, rise, lines, grow, drain)
//   data-scrub    follows the scroll position (scene, video, from-left, from-right, end)
//   data-hang     a logo on its rope beside the hero
// Nothing is hidden or shifted unless this script runs, and it does not run for visitors who asked
// for reduced motion.
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Longer than the longest reveal and its delay, after which the element is left as it was. */
const REVEAL_MS = 1900;
const STAGGER_MS = 90;

/** The style at distance q from rest: 1 is where it starts, 0 is in place. */
const SCRUB: Record<string, (q: number, narrow: boolean) => string> = {
  scene: (q) => `perspective(1400px) translateY(${q * 90}px) rotateX(${q * 14}deg) scale(${1 - q * 0.1})`,
  video: (q) => `perspective(1400px) rotateX(${q * 16}deg) scale(${1 - q * 0.14})`,
  "from-left": (q, narrow) =>
    narrow
      ? `translateY(${q * 90}px) scale(${1 - q * 0.06})`
      : `translateX(${q * -70}px) rotate(${q * -5}deg) scale(${1 - q * 0.06})`,
  "from-right": (q, narrow) =>
    narrow
      ? `translateY(${q * 90}px) scale(${1 - q * 0.06})`
      : `translateX(${q * 70}px) rotate(${q * 4}deg) scale(${1 - q * 0.06})`,
  end: (q) => `translateY(${q * 60}px) scale(${1 - q * 0.08})`,
};

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

export function MotionLayer() {
  const pathname = usePathname();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
    const narrow = window.matchMedia("(max-width: 699.98px)");
    const desktop = window.matchMedia("(min-width: 1024px)");

    // Reveals. Only what starts below the screen is hidden, so that nothing blinks.
    const timers: number[] = [];
    const waiting = new Set<HTMLElement>();
    const show = (element: HTMLElement) => {
      if (!waiting.delete(element)) return;
      observer.unobserve(element);
      element.dataset.mv = "in";
      timers.push(window.setTimeout(() => delete element.dataset.mv, REVEAL_MS));
    };
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && show(entry.target as HTMLElement)),
      // The large top margin also counts what a jump down the page has already passed.
      { rootMargin: "100000px 0px -10% 0px" },
    );
    for (const element of all("[data-reveal]")) {
      if (element.getBoundingClientRect().top < window.innerHeight) continue;
      // Siblings follow each other.
      const before = [...(element.parentElement?.children ?? [])].filter((s) => waiting.has(s as HTMLElement));
      element.style.setProperty("--d", `${Math.min(before.length, 5) * STAGGER_MS}ms`);
      element.dataset.mv = "wait";
      waiting.add(element);
      observer.observe(element);
    }
    // The keyboard never lands on something that cannot be seen.
    const showFocused = (event: FocusEvent) => {
      for (let e = event.target as HTMLElement | null; e; e = e.parentElement) {
        if (e.dataset.mv !== undefined) {
          waiting.delete(e);
          observer.unobserve(e);
          delete e.dataset.mv;
        }
        // Taking the attribute away does not stop a fade that has already begun.
        e.getAnimations().forEach((animation) => animation.finish());
      }
    };
    document.addEventListener("focusin", showFocused);

    // What follows the scroll, all drawn by one frame loop that stops when nothing changes.
    // What is already seen stays upright: tilting it now would make it jump. Not seen yet is what
    // starts below the screen, or still waits for its turn in the page's opening.
    const held = (e: HTMLElement) =>
      e.getAnimations().some((a) => Number(a.currentTime ?? 0) < Number(a.effect?.getTiming().delay ?? 0));
    const unseen = all("[data-scrub]").filter(
      (e) => e.getBoundingClientRect().top >= window.innerHeight || held(e),
    );
    const scrubbed = unseen.map((element) => ({
      element,
      style: SCRUB[element.dataset.scrub!],
      top: 0,
      at: 0,
    }));
    const distance = (top: number) =>
      clamp((top - window.scrollY - window.innerHeight * 0.42) / (window.innerHeight * 0.58), 0, 1);
    const measure = () => {
      for (const item of scrubbed) {
        const kept = item.element.style.transform;
        item.element.style.transform = "none";
        // The offset of an entrance still under way is not part of where the element rests.
        const entering = parseFloat(getComputedStyle(item.element).translate.split(" ")[1] ?? "") || 0;
        item.top = item.element.getBoundingClientRect().top - entering + window.scrollY;
        item.element.style.transform = kept;
      }
    };
    // The logos hang as pendulums, pushed by the scroll and the pointer.
    const hanging = all("[data-hang]").map((element, i) => {
      const length = parseFloat(element.style.height);
      return {
        element,
        angle: i % 2 ? -9 : 9,
        speed: 0,
        stiffness: 5200 / (length + 60),
        side: i < 3 ? 1 : -1,
        depth: 0.12 + (length / 510) * 0.4,
      };
    });
    const art = document.querySelector<HTMLElement>("[data-end-art]");
    const progress = document.querySelector<HTMLElement>("[data-progress]");
    const nav = document.querySelector<HTMLElement>('[data-testid="nav-pill"]');

    let frame = 0;
    let lastTime = 0;
    let lastY = window.scrollY;
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      const y = window.scrollY;
      const pushed = y - lastY;
      lastY = y;
      let busy = pushed !== 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progress) progress.style.transform = `scaleX(${max > 0 ? clamp(y / max, 0, 1) : 0})`;
      nav?.toggleAttribute("data-compact", y > 140);
      // At the very bottom, the last items can never rise far enough to be observed.
      if (y >= max - 2) waiting.forEach(show);

      for (const item of scrubbed) {
        const target = distance(item.top);
        item.at += (target - item.at) * (1 - Math.exp(-dt * 11));
        if (Math.abs(target - item.at) < 0.001) item.at = target;
        else busy = true;
        const q = narrow.matches ? item.at * 0.55 : item.at;
        item.element.style.transform = q === 0 ? "" : item.style(q, narrow.matches);
      }
      if (art) art.style.translate = `0 ${clamp(max - y, 0, 700) * 0.12}px`;
      if (desktop.matches && y < window.innerHeight * 1.2) {
        for (const h of hanging) {
          h.speed += (-h.stiffness * h.angle - 1.5 * h.speed) * dt + pushed * 0.11 * h.side;
          h.angle = clamp(h.angle + h.speed * dt, -15, 15);
          if (Math.abs(h.angle) > 0.05 || Math.abs(h.speed) > 0.1) busy = true;
          else h.angle = h.speed = 0;
          h.element.style.rotate = `${h.angle}deg`;
          h.element.style.transform = `translateY(${-y * h.depth}px)`;
        }
      }
      frame = busy ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (frame) return;
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const nudge = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !desktop.matches || window.scrollY > window.innerHeight) return;
      for (const h of hanging) {
        const tile = h.element.firstElementChild!.getBoundingClientRect();
        const reach = Math.hypot(event.clientX - tile.x - tile.width / 2, event.clientY - tile.y - tile.height / 2);
        if (reach > 110) continue;
        h.speed -= clamp(event.movementX, -30, 30) * 0.9;
        wake();
      }
    };

    const resized = new ResizeObserver(() => {
      measure();
      wake();
    });
    measure();
    for (const item of scrubbed) item.at = distance(item.top);
    resized.observe(document.body);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
    window.addEventListener("pointermove", nudge, { passive: true });
    wake();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resized.disconnect();
      timers.forEach(clearTimeout);
      document.removeEventListener("focusin", showFocused);
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
      window.removeEventListener("pointermove", nudge);
      all("[data-mv]").forEach((e) => delete e.dataset.mv);
      for (const { element } of scrubbed) element.style.transform = "";
    };
  }, [pathname]);

  return null;
}
