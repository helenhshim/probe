"use client";
// The orb: four voice states as a data-state attribute (CSS does the drawing), plus an optional
// volume getter whose 0..1 value scales the orb through one CSS variable (transform only, no re-render).
import { useEffect, useRef } from "react";

export type OrbState = "off" | "listening" | "speaking" | "thinking" | "idle";

export function Orb({ state, size = 84, getVolume }: { state: OrbState; size?: number; getVolume?: () => number }) {
  const lvl = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = lvl.current;
    if (!el || !getVolume || (state !== "listening" && state !== "speaking")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      const v = Math.min(1, Math.max(0, getVolume()));
      smooth += (v - smooth) * 0.25; // ease so the orb doesn't flicker
      el.style.setProperty("--vol", smooth.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.style.setProperty("--vol", "0");
    };
  }, [state, getVolume]);

  return (
    <div className="orb-wrap" data-state={state} style={{ "--size": `${size}px` } as React.CSSProperties} aria-hidden="true">
      <div className="lvl" ref={lvl}>
        <div className="orb" />
        <span className="ring" />
        <span className="ring" />
        <span className="ring" />
        <div className="waves">
          <svg viewBox="0 0 800 90" preserveAspectRatio="none"><path d="M0 45 Q50 12 100 45 T200 45 T300 45 T400 45 T500 45 T600 45 T700 45 T800 45" fill="none" stroke="#7c6fb0" strokeWidth="2" strokeLinecap="round" strokeOpacity=".75" /></svg>
          <svg viewBox="0 0 800 90" preserveAspectRatio="none"><path d="M0 45 Q25 72 50 45 T100 45 T150 45 T200 45 T250 45 T300 45 T350 45 T400 45 T450 45 T500 45 T550 45 T600 45 T650 45 T700 45 T750 45 T800 45" fill="none" stroke="#4aa58a" strokeWidth="1.6" strokeLinecap="round" strokeOpacity=".75" /></svg>
          <svg viewBox="0 0 800 90" preserveAspectRatio="none"><path d="M0 45 Q100 28 200 45 T400 45 T600 45 T800 45" fill="none" stroke="#d98a5f" strokeWidth="1.8" strokeLinecap="round" strokeOpacity=".75" /></svg>
        </div>
      </div>
    </div>
  );
}

export function MiniOrb() {
  return <span className="mini" aria-hidden="true" />;
}
