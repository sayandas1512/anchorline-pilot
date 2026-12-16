"use client";
import { useEffect, useRef, useState } from "react";

const still = () =>
  typeof document !== "undefined" &&
  (document.documentElement.classList.contains("still") || window.matchMedia("(prefers-reduced-motion: reduce)").matches);

/** Header tightens once the page is scrolled. (Scroll reveal itself runs from the inline head script.) */
export function MotionRoot() {
  useEffect(() => {
    const root = document.documentElement;
    const onScroll = () => root.classList.toggle("scrolled", window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return null;
}

/**
 * Counts up to `value` when it comes into view. The server renders the final value, and the number only
 * changes from inside animation frames, so if frames never run the correct final value simply stays.
 */
export function Count({ value, kind = "int", dp = 0 }: { value: number; kind?: "int" | "usd" | "pct"; dp?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = (n: number) => {
    if (kind === "usd") return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
    if (kind === "pct") return `${n.toFixed(dp)}%`;
    return Math.round(n).toLocaleString("en-US");
  };
  const [text, setText] = useState(fmt(value));
  useEffect(() => {
    const el = ref.current;
    if (!el || still() || !Number.isFinite(value) || !("IntersectionObserver" in window)) return;
    // Large values start near their final value so a $100k figure settles rather than racing from zero.
    const from = Math.abs(value) > 1000 ? value * 0.96 : 0;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      let t0 = 0;
      const tick = (t: number) => {
        if (!t0) t0 = t;
        const p = Math.min(1, (t - t0) / 1400);
        if (p < 1 && !still()) {
          setText(fmt(from + (value - from) * (1 - Math.pow(1 - p, 4))));
          raf = requestAnimationFrame(tick);
        } else setText(fmt(value));
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <span ref={ref} aria-label={fmt(value)}>
      {text}
    </span>
  );
}
