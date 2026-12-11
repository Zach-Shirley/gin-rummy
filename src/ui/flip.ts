import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Slides cards from where they were to where they are now.
 * Anything with data-flip="key" is tracked; cards new to the table start from a named source element.
 */
export function useFlip(root: RefObject<HTMLElement | null>, deps: unknown[], sourceFor: (key: string) => string | null) {
  const prev = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, DOMRect>();
    const items = [...el.querySelectorAll<HTMLElement>("[data-flip]")];
    for (const item of items) item.getAnimations().forEach((a) => a.cancel());
    for (const item of items) now.set(item.dataset.flip!, item.getBoundingClientRect());
    if (prev.current.size && !still) {
      for (const item of items) {
        const key = item.dataset.flip!;
        const to = now.get(key)!;
        let from = prev.current.get(key);
        if (!from) {
          const source = sourceFor(key);
          from = source ? el.querySelector(source)?.getBoundingClientRect() : undefined;
        }
        if (!from || !to.width) continue;
        const dx = from.left - to.left;
        const dy = from.top - to.top;
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;
        item.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 30 }, { transform: "none", zIndex: 30 }], { duration: 300, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" });
      }
    }
    prev.current = now;
    // eslint-disable-next-line
  }, deps);
}
