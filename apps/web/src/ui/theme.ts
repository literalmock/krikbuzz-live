import { useEffect, useState } from "react";
import { useMediaQuery } from "./hooks.ts";

const KEY = "krikbuzz.theme"; // public/theme.js reads it too.
type Theme = "light" | "dark";

/** The theme in use, and a way to switch. Follows the device until the fan picks the other one. */
export function useTheme(): [Theme, () => void] {
  const device: Theme = useMediaQuery("(prefers-color-scheme: dark)") ? "dark" : "light";
  const [chosen, setChosen] = useState(
    () => document.documentElement.dataset.theme as Theme | undefined,
  );
  const theme = chosen ?? device;

  // Colours the browser's own bar to match.
  useEffect(() => {
    const color = theme === "dark" ? "#11131b" : "#faf8ff";
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = color;
    }
  }, [theme]);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    // Back on the device's own theme, there is nothing to remember.
    const choice = next === device ? undefined : next;
    if (choice) document.documentElement.dataset.theme = choice;
    else delete document.documentElement.dataset.theme;
    try {
      if (choice) localStorage.setItem(KEY, choice);
      else localStorage.removeItem(KEY);
    } catch {} // Storage can be blocked. The choice then lasts until the page closes.
    setChosen(choice);
  }

  return [theme, toggle];
}
