"use client";

// Anicon: animated SVG icons. https://shivarajbadu.github.io/anicon/
// The base of every icon installed from the Anicon registry. An icon file hands it the
// icon's shapes and keyframes; this file draws the <svg> and decides when it plays.
// The motion is CSS alone, so there is no animation library to install.
import * as React from "react";

export type AniconTrigger = "hover" | "click" | "loop" | "none";

// React has an onToggle of its own, for <details>; here it is the toggle icons'.
export interface AniconProps extends Omit<React.SVGProps<SVGSVGElement>, "ref" | "onToggle"> {
  /** Width and height. Default 24. */
  size?: number | string;
  /** Keep the stroke the same thickness at every size. */
  absoluteStrokeWidth?: boolean;
  /** What plays the animation. Default "hover". A click replays it too, unless this is "loop" or "none". */
  trigger?: AniconTrigger;
  /** How long the animation runs: milliseconds, or a CSS time such as "1.2s". */
  duration?: number | string;
  /** Toggle icons: the state, when you hold it yourself. */
  on?: boolean;
  /** Toggle icons: the state to start in. */
  defaultOn?: boolean;
  /** Toggle icons: called with the new state on every click. */
  onToggle?: (on: boolean) => void;
}

interface BaseProps extends AniconProps {
  /** The icon's name in the library. */
  name: string;
  /** The keyframes this icon plays. */
  css?: string;
  /** A two-state icon: a click switches it. */
  toggle?: boolean;
}

// What every icon shares: when an icon plays, how a toggle switches, reduced motion.
const CORE = "__ANI_CORE_CSS__";

// React 19 lifts a <style> that has a precedence into <head>, once per href.
// Older React gets the same sheet added by hand.
const LIFTS = Number.parseInt(React.version, 10) >= 19;

function Sheet({ id, css }: { id: string; css: string }) {
  React.useInsertionEffect(() => {
    if (LIFTS || document.querySelector(`style[data-anicon="${id}"]`)) return;
    const style = document.createElement("style");
    style.setAttribute("data-anicon", id);
    style.textContent = css;
    document.head.appendChild(style);
  }, [id, css]);
  if (!LIFTS) return null;
  const lift = { href: `anicon-${id}`, precedence: "anicon" } as React.StyleHTMLAttributes<HTMLStyleElement>;
  return <style {...lift}>{css}</style>;
}

const runs = new WeakMap<Element, number>();

/** Restart an icon's animation from code: `play(ref.current)`. */
export function play(svg: SVGSVGElement | null): void {
  if (!svg) return;
  svg.classList.remove("ani-playing");
  svg.classList.add("ani-resetting");
  // Reading the box applies the styles, so the animation restarts even if it just ran on hover.
  void svg.getBoundingClientRect();
  svg.classList.remove("ani-resetting");
  svg.classList.add("ani-playing");
  const run = (runs.get(svg) ?? 0) + 1;
  runs.set(svg, run);
  const animations = svg.getAnimations({ subtree: true });
  void Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))).then(() => {
    // A later play owns the class now.
    if (runs.get(svg) === run) svg.classList.remove("ani-playing");
  });
}

export const Anicon = React.forwardRef<SVGSVGElement, BaseProps>(function Anicon(
  { name, css, toggle, size = 24, strokeWidth = 2, absoluteStrokeWidth, trigger, duration, on, defaultOn = false, onToggle, className, style, onClick, children, ...props },
  ref,
) {
  const [inner, setInner] = React.useState(defaultOn);
  const state = on ?? inner;

  const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const svg = event.currentTarget;
    if (trigger !== "none") {
      if (toggle) {
        const next = !state;
        if (on === undefined) setInner(next);
        if (next) play(svg);
        onToggle?.(next);
      } else if (trigger !== "loop") play(svg);
    }
    onClick?.(event);
  };

  const time = typeof duration === "number" ? `${duration}ms` : duration;
  return (
    <>
      <Sheet id="core" css={CORE} />
      {css ? <Sheet id={name} css={css} /> : null}
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        data-ani-trigger={trigger && trigger !== "hover" ? trigger : undefined}
        data-ani-toggle={toggle ? "" : undefined}
        data-state={toggle ? (state ? "on" : "off") : undefined}
        {...props}
        className={["ani", `ani-icon-${name}`, className].filter(Boolean).join(" ")}
        style={time ? ({ "--ani-duration": time, ...style } as React.CSSProperties) : style}
        onClick={handleClick}
      >
        {children}
      </svg>
    </>
  );
});
