import type { LiveMatch } from "./match-store.ts";

/** Change the number when the saved shape changes, so that an old copy is not misread. */
const keyOf = (matchId: string) => `krikbuzz.match.1.${matchId}`;

export interface SavedMatch {
  match: LiveMatch;
  /** Milliseconds since 1970. */
  savedAt: number;
}

export function saveMatch(matchId: string, match: LiveMatch): void {
  try {
    const saved: SavedMatch = { match, savedAt: Date.now() };
    localStorage.setItem(keyOf(matchId), JSON.stringify(saved));
  } catch {} // Storage can be blocked or full. The match then needs a network.
}

export function loadSaved(matchId: string): SavedMatch | null {
  try {
    return JSON.parse(localStorage.getItem(keyOf(matchId)) ?? "null");
  } catch {
    return null;
  }
}
