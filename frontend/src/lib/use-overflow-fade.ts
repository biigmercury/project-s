"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

const FADE_PX = 28;

/**
 * Fades the edges of a horizontally scrolling row while more content sits
 * past that edge, so a cut-off row reads as "scroll for more".
 */
export function useOverflowFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft > 2;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    // The observer also fires once on observe, which sets the initial state.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  const mask = `linear-gradient(to right, ${edges.start ? "transparent" : "#000"}, #000 ${FADE_PX}px, #000 calc(100% - ${FADE_PX}px), ${edges.end ? "transparent" : "#000"})`;
  const style: CSSProperties | undefined =
    edges.start || edges.end ? { maskImage: mask, WebkitMaskImage: mask } : undefined;
  return { ref, style, edges };
}
