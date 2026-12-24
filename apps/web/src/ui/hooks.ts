import { useEffect, useState, useSyncExternalStore } from "react";

/** The part of the address after "#", which decides what is shown and works with Back. */
export function useHash(): string {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("hashchange", listener);
      return () => window.removeEventListener("hashchange", listener);
    },
    () => window.location.hash.slice(1),
  );
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Height of the top bar in pixels: 3.25rem in the styles, so it grows with the text size. */
const topbarHeight = () =>
  3.25 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

/** Whether an element has scrolled up out of sight, behind the top bar. */
export function useScrolledPast(element: Element | null): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry && setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: `-${topbarHeight()}px 0px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return past;
}
