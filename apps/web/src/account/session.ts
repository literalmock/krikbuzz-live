import type { ApiError, User } from "@krikbuzz/shared";
import { useSyncExternalStore } from "react";

const KEY = "krikbuzz.token";

export interface Session {
  token: string;
  user: User;
}

let session: Session | null = null;
const listeners = new Set<() => void>();

function set(next: Session | null): void {
  session = next;
  // Storage can be blocked, such as in private windows. The login then lasts until the page closes.
  try {
    if (next) localStorage.setItem(KEY, next.token);
    else localStorage.removeItem(KEY);
  } catch {}
  for (const listener of listeners) listener();
}

/** Logs in again with the token from last time, if it still works. */
export async function restoreSession(): Promise<void> {
  let token: string | null = null;
  try {
    token = localStorage.getItem(KEY);
  } catch {}
  if (!token) return;
  try {
    const response = await fetch("/api/auth/me", { headers: { authorization: `Bearer ${token}` } });
    if (response.ok) set({ token, user: (await response.json()).user });
    else if (response.status === 401) set(null);
  } catch {
    // No network. Keep the token for the next visit.
  }
}

/** Logs in or signs up. Returns a message to show if it did not work. */
export async function authenticate(
  action: "login" | "signup",
  fields: { email: string; password: string; name?: string },
): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fields),
    });
  } catch {
    return "Can't reach Krikbuzz. Check your connection and try again.";
  }
  const body: Session | ApiError | null = await response.json().catch(() => null);
  if (body && "token" in body) {
    set(body);
    return null;
  }
  if (body && response.status < 500) {
    const { code, message } = body.error;
    if (code === "EMAIL_TAKEN") return "This email already has an account. Log in instead.";
    if (code === "INVALID_CREDENTIALS") return "Wrong email or password.";
    return `${message}.`;
  }
  return "Something went wrong on our side. Try again in a moment.";
}

export const logOut = () => set(null);

export function useSession(): Session | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => session,
  );
}
