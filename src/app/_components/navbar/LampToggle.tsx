"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * LampToggle — a hanging lamp that IS the dark-mode switch.
 *
 * - The lamp is the button. There is no separate control next to it.
 * - Drag the lamp or its cord down past the threshold: the theme flips at the
 *   moment of the pull.
 * - On release the lamp swings like a pendulum and settles.
 * - Click / tap / Enter / Space also flip it, with a smaller swing.
 *
 * Works three ways, pick one:
 *
 * 1. Your own theme state (e.g. the portfolio's Navbar):
 *      <LampToggle theme={theme as "light" | "dark"}
 *                  onToggle={() => setTheme(t => t === "dark" ? "light" : "dark")} />
 *
 * 2. next-themes:
 *      const { resolvedTheme, setTheme } = useTheme();
 *      <LampToggle isDark={resolvedTheme === "dark"}
 *                  onChange={(next) => setTheme(next ? "dark" : "light")} />
 *
 * 3. No wiring at all (self-managed): <LampToggle />
 *    It toggles the `dark` class on <html> and remembers the choice in
 *    localStorage under `storageKey`.
 *
 * No dependencies beyond React. Styles are scoped to this component.
 */

export type LampToggleProps = {
  /** Controlled mode: is dark on right now? */
  isDark?: boolean;
  /** Controlled mode: receives the next value the moment the cord is pulled. */
  onChange?: (next: boolean) => void;
  /** Convenience alias for an existing "light" | "dark" state. */
  theme?: "light" | "dark";
  /** Convenience alias for an existing toggle handler. */
  onToggle?: () => void;
  /** How far the cord must be pulled (px) before the theme flips. Default 18. */
  pullThreshold?: number;
  /** localStorage key used in self-managed mode. Default "theme". */
  storageKey?: string;
  /** Show the one-time "Pull me" hint and the gentle invite sway. Default true. */
  showHint?: boolean;
  className?: string;
  /** Accessible label. Default "Toggle dark mode". */
  label?: string;
};

const PULL_BASE = 12; // resting length of the pull cord, px
const PULL_MAX = 30; // how far the cord can stretch, px
const SWING_PERIOD = 1200; // ms for one full back-and-forth
const SWING_TAU = 780; // damping time constant, ms

export default function LampToggle({
  isDark,
  onChange,
  theme,
  onToggle,
  pullThreshold = 18,
  storageKey = "theme",
  showHint = true,
  className = "",
  label = "Lamp switch: pull the cord down, or press, to switch between light and dark mode",
}: LampToggleProps) {
  const controlled = isDark !== undefined || theme !== undefined;
  const [selfDark, setSelfDark] = useState(false);
  const [hint, setHint] = useState(false);
  const hintKey = `${storageKey}:lamp-hint`;
  const dark = isDark ?? (theme ? theme === "dark" : selfDark);

  const anchorRef = useRef<HTMLDivElement>(null);
  const pullRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const reduceRef = useRef(false);
  const darkRef = useRef(dark);
  const drag = useRef({
    active: false,
    startY: 0,
    pull: 0,
    triggered: false,
    moved: false,
    pointerId: -1,
  });
  const suppressClick = useRef(false);

  darkRef.current = dark;

  useEffect(() => {
    reduceRef.current =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Self-managed mode: pick up the current theme once, on mount.
  useEffect(() => {
    if (controlled) return;
    let initial = false;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) initial = saved === "dark";
      else initial = document.documentElement.classList.contains("dark");
    } catch {
      /* private mode, no storage */
    }
    setSelfDark(initial);
  }, [controlled, storageKey]);

  const markSeen = useCallback(() => {
    setHint(false);
    try {
      localStorage.setItem(hintKey, "seen");
    } catch {
      /* storage unavailable */
    }
  }, [hintKey]);

  /** Damped pendulum hanging from the ceiling plate. */
  const swing = useCallback((amplitude: number) => {
    const el = anchorRef.current;
    if (!el) return;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (reduceRef.current) {
      el.style.transform = "rotate(0deg)";
      return;
    }
    const amp = Math.max(6, Math.min(22, amplitude));
    const start = performance.now();
    const step = (now: number) => {
      const t = now - start;
      const decay = Math.exp(-t / SWING_TAU);
      const a = amp * decay * Math.cos((2 * Math.PI * t) / SWING_PERIOD);
      el.style.transform = `rotate(${a.toFixed(2)}deg)`;
      if (decay * amp > 0.15) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        el.style.transform = "rotate(0deg)";
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  // First visit only: show the "Pull me" hint and give the lamp a small nudge,
  // so it is obvious the lamp itself is the switch.
  useEffect(() => {
    if (!showHint || typeof window === "undefined") return;
    let seen = false;
    try {
      seen = localStorage.getItem(hintKey) === "seen";
    } catch {
      /* storage unavailable */
    }
    if (seen) return;
    setHint(true);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => swing(5.5), 700);
    return () => clearTimeout(t);
  }, [hintKey, showHint, swing]);

  const setPull = useCallback((dy: number, animate: boolean) => {
    const cord = pullRef.current;
    const anchor = anchorRef.current;
    if (!cord) return;
    cord.style.transition = animate
      ? "height 340ms cubic-bezier(.22,1,.36,1)"
      : "none";
    cord.style.height = `${PULL_BASE + dy}px`;
    if (anchor && !animate) {
      // the whole lamp leans a touch while it is being pulled
      anchor.style.transform = `rotate(${(-dy * 0.12).toFixed(2)}deg)`;
    }
  }, []);

  const flip = useCallback(() => {
    markSeen();
    const next = !darkRef.current;
    if (controlled) {
      if (onChange) onChange(next);
      else if (onToggle) onToggle();
      return;
    }
    setSelfDark(next);
    try {
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem(storageKey, next ? "dark" : "light");
    } catch {
      /* storage unavailable: the class change still applies */
    }
  }, [controlled, markSeen, onChange, onToggle, storageKey]);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    markSeen();
    drag.current = {
      active: true,
      startY: e.clientY,
      pull: 0,
      triggered: false,
      moved: false,
      pointerId: e.pointerId,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety, not a requirement */
    }
    if (anchorRef.current && rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      anchorRef.current.style.transform = "rotate(0deg)";
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d.active) return;
    const dy = Math.max(0, Math.min(PULL_MAX, e.clientY - d.startY));
    d.pull = dy;
    if (dy > 4) d.moved = true;
    setPull(dy, false);
    if (!d.triggered && dy >= pullThreshold) {
      d.triggered = true;
      flip(); // the flip happens at the moment of the pull
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    try {
      e.currentTarget.releasePointerCapture(d.pointerId);
    } catch {
      /* pointer already released */
    }
    setPull(0, true);
    if (d.triggered) {
      suppressClick.current = true;
      swing(7 + d.pull * 0.4);
    } else if (d.moved) {
      suppressClick.current = true; // dragged, but not far enough: no flip
      swing(5);
    }
  };

  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    flip();
    swing(9);
  };

  return (
    <div
      className={`lamp-slot ${className}`}
      data-theme={dark ? "dark" : "light"}
    >
      <style>{styles}</style>
      <div className="lamp-anchor" ref={anchorRef}>
        <span className="lamp-plate" />
        <span className="lamp-wire" />
        <button
          type="button"
          className="lamp-head"
          aria-label={label}
          aria-pressed={dark}
          title={dark ? "Switch to light mode" : "Switch to dark mode"}
          onClick={onClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="lamp-halo" />
          <span className="lamp-shade" />
          <span className="lamp-rim" />
          <span className="lamp-bulb" />
          <span className="lamp-cone" />
        </button>
        <div className="lamp-pull" ref={pullRef}>
          <button
            type="button"
            className="lamp-knob"
            tabIndex={-1}
            aria-hidden="true"
            onClick={onClick}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        </div>
      </div>
      <span className="lamp-hint" data-show={hint ? "true" : "false"} aria-hidden="true">
        Pull me
      </span>
    </div>
  );
}

const styles = `
.lamp-slot {
  position: relative;
  width: 48px;
  height: 46px;
  flex: 0 0 auto;
  --lamp-metal: #64748b;
  --lamp-cord: #64748b;
  --lamp-rim: linear-gradient(90deg, #b6c2d1, #64748b);
  --lamp-shade: linear-gradient(180deg, #ffffff 0%, #e2e8f0 45%, #b6c2d1 100%);
  --lamp-shade-shadow: inset 0 1px 0 rgba(255,255,255,.9), inset 0 -3px 4px rgba(15,23,42,.18), 0 1px 2px rgba(15,23,42,.22);
  --lamp-bulb: radial-gradient(circle at 35% 30%, #ffffff 0%, #e8edf3 55%, #c3cedb 100%);
  --lamp-bulb-glow: inset 0 0 0 1px rgba(15,23,42,.16), inset 0 0 2px rgba(15,23,42,.18);
  --lamp-glow: 0;
  --lamp-knob: #64748b;
  --lamp-knob-border: #475569;
  --lamp-hint-bg: #ffffff;
  --lamp-hint-fg: #334155;
  --lamp-hint-border: rgba(15,23,42,.14);
}
.lamp-slot[data-theme="dark"] {
  --lamp-metal: #475569;
  --lamp-cord: #cbd5e1;
  --lamp-rim: linear-gradient(90deg, #64748b, #f59e0b);
  --lamp-shade: linear-gradient(180deg, #7c8aa0 0%, #3f4c60 45%, #1e293b 100%);
  --lamp-shade-shadow: inset 0 1px 0 rgba(255,255,255,.35), inset 0 -3px 5px rgba(0,0,0,.45), 0 0 10px rgba(251,191,36,.4);
  --lamp-bulb: radial-gradient(circle at 35% 30%, #fffbe8 0%, #fde68a 55%, #f59e0b 100%);
  --lamp-bulb-glow: 0 0 9px 2px rgba(251,191,36,.8), 0 0 22px 7px rgba(251,191,36,.25);
  --lamp-glow: 1;
  --lamp-knob: #fbbf24;
  --lamp-knob-border: #f59e0b;
  --lamp-hint-bg: #1e293b;
  --lamp-hint-fg: #e2e8f0;
  --lamp-hint-border: rgba(226,232,240,.18);
}
.lamp-anchor {
  position: absolute;
  top: -6px;
  left: 0;
  right: 0;
  height: 0;
  transform-origin: 50% 0;
  will-change: transform;
}
.lamp-plate {
  position: absolute; top: 0; left: 50%; transform: translateX(-50%);
  width: 20px; height: 3px; border-radius: 2px;
  background: var(--lamp-metal);
  transition: background .4s ease;
}
.lamp-wire {
  position: absolute; top: 3px; left: 50%; transform: translateX(-50%);
  width: 1.5px; height: 9px;
  background: var(--lamp-metal);
  transition: background .4s ease;
}
.lamp-head {
  position: absolute; top: 13px; left: 50%; transform: translateX(-50%);
  width: 40px; height: 26px;
  padding: 0; margin: 0; border: 0; background: transparent;
  cursor: grab;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
}
.lamp-head:active { cursor: grabbing; }
.lamp-head:focus-visible { outline: 2px solid #6366f1; outline-offset: 3px; border-radius: 10px; }
.lamp-shade {
  position: absolute; top: 0; left: 50%; transform: translateX(-50%);
  width: 34px; height: 17px;
  border-radius: 50% 50% 22% 22% / 78% 78% 26% 26%;
  background: var(--lamp-shade);
  box-shadow: var(--lamp-shade-shadow);
  transition: background .45s ease, box-shadow .45s ease;
}
.lamp-rim {
  position: absolute; top: 15px; left: 50%; transform: translateX(-50%);
  width: 32px; height: 2.5px; border-radius: 2px;
  background: var(--lamp-rim);
  transition: background .45s ease;
}
.lamp-bulb {
  position: absolute; top: 17px; left: 50%; transform: translateX(-50%);
  width: 10px; height: 10px; border-radius: 50%;
  background: var(--lamp-bulb);
  box-shadow: var(--lamp-bulb-glow);
  transition: background .45s ease, box-shadow .45s ease;
}
.lamp-halo {
  position: absolute; top: 5px; left: 50%; transform: translateX(-50%);
  width: 42px; height: 42px; border-radius: 50%;
  background: radial-gradient(circle, rgba(253,224,71,.5) 0%, rgba(253,224,71,0) 68%);
  opacity: var(--lamp-glow);
  filter: blur(2px);
  pointer-events: none;
  transition: opacity .45s ease;
}
.lamp-cone {
  position: absolute; top: 26px; left: 50%; transform: translateX(-50%);
  width: 56px; height: 26px;
  background: linear-gradient(180deg, rgba(253,230,138,.55) 0%, rgba(253,230,138,0) 100%);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  opacity: calc(var(--lamp-glow) * .6);
  filter: blur(3px);
  pointer-events: none;
  transition: opacity .45s ease;
}
.lamp-pull {
  position: absolute; top: 32px; left: 50%; transform: translateX(-50%);
  width: 1px; height: 12px;
  background: var(--lamp-cord);
  transition: background .4s ease;
}
.lamp-knob {
  position: absolute; top: 100%; left: 50%; transform: translate(-50%, -50%);
  width: 9px; height: 9px; padding: 0; border-radius: 50%;
  border: 1.5px solid var(--lamp-knob-border);
  background: var(--lamp-knob);
  box-shadow: 0 1px 2px rgba(15,23,42,.3);
  cursor: grab;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
  transition: background .4s ease, border-color .4s ease, box-shadow .25s ease;
}
.lamp-knob:hover { box-shadow: 0 0 0 3px rgba(99,102,241,.18); }
.lamp-knob:active { cursor: grabbing; }
.lamp-hint {
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%) translateY(-4px);
  padding: 3px 8px 4px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1;
  letter-spacing: .01em;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
  background: var(--lamp-hint-bg);
  color: var(--lamp-hint-fg);
  border: 1px solid var(--lamp-hint-border);
  box-shadow: 0 2px 6px rgba(15,23,42,.14);
  opacity: 0;
  transition: opacity .35s ease, transform .35s ease;
}
.lamp-hint::before {
  content: "";
  position: absolute;
  top: -4px;
  left: 50%;
  width: 6px;
  height: 6px;
  transform: translateX(-50%) rotate(45deg);
  background: var(--lamp-hint-bg);
  border-left: 1px solid var(--lamp-hint-border);
  border-top: 1px solid var(--lamp-hint-border);
}
.lamp-hint[data-show="true"] {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}
@media (prefers-reduced-motion: reduce) {
  .lamp-pull { transition: height .12s linear !important; }
  .lamp-hint { transition: none !important; }
}
`;
