import { useEffect, useRef, useState } from "react";

export interface Alerts {
  /** "unavailable" until it is known that this browser and the server can both do it. */
  state: "unavailable" | "off" | "on" | "blocked";
  busy: boolean;
  problem: string | null;
  toggle: () => void;
}

const FAILED = "That did not work. Check your connection and try again.";
/** Privacy browsers such as Helium offer push, but without the service that delivers it. */
const NO_PUSH_SERVICE =
  "This browser could not reach a push service, and some browsers have it turned off. Try again, or open this page in Chrome.";

async function tellServer(matchId: string, method: "POST" | "DELETE", body: unknown) {
  const response = await fetch(`/api/matches/${matchId}/push`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Returned ${response.status}`);
}

/** Whether a subscription was made with this key. With another one it gets no alerts. */
function madeWith(subscription: PushSubscription, key: string): boolean {
  const used = subscription.options.applicationServerKey;
  if (!used) return false;
  const text = btoa(String.fromCharCode(...new Uint8Array(used)));
  return text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "") === key;
}

/** Notifications for wickets on this device, which also come while the app is closed. */
export function useWicketAlerts(matchId: string): Alerts {
  const [state, setState] = useState<Alerts["state"]>("unavailable");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const push = useRef<{ manager: PushManager; key: string } | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
      return;
    }
    let stopped = false;
    (async () => {
      // Never ready in development, which has no service worker.
      const { pushManager: manager } = await navigator.serviceWorker.ready;
      const response = await fetch("/api/push/key");
      const key: string | null = response.ok ? (await response.json()).publicKey : null;
      if (!key || stopped) return;
      push.current = { manager, key };
      const subscription = await manager.getSubscription();
      const works = subscription !== null && madeWith(subscription, key);
      if (subscription && !works) await subscription.unsubscribe();
      if (stopped) return;
      if (Notification.permission === "denied") setState("blocked");
      else setState(works ? "on" : "off");
      // In case the server has lost it.
      if (works) await tellServer(matchId, "POST", subscription);
    })().catch(() => {}); // Nothing the fan asked for has failed. The next visit tries again.
    return () => {
      stopped = true;
    };
  }, [matchId]);

  async function turnOn({ manager, key }: { manager: PushManager; key: string }) {
    const permission = await Notification.requestPermission();
    if (permission === "denied") setState("blocked");
    if (permission !== "granted") return;
    const subscription = await manager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    try {
      await tellServer(matchId, "POST", subscription);
    } catch (error) {
      await subscription.unsubscribe();
      throw error;
    }
    setState("on");
  }

  async function turnOff({ manager }: { manager: PushManager }) {
    const subscription = await manager.getSubscription();
    await subscription?.unsubscribe();
    setState("off");
    // If this fails, the server finds out with the next wicket that the address is gone.
    if (subscription) {
      await tellServer(matchId, "DELETE", { endpoint: subscription.endpoint }).catch(() => {});
    }
  }

  async function toggle() {
    if (!push.current || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await (state === "on" ? turnOff : turnOn)(push.current);
    } catch (error) {
      const noService = error instanceof DOMException && error.name === "AbortError";
      setProblem(noService ? NO_PUSH_SERVICE : FAILED);
    }
    setBusy(false);
  }

  return { state, busy, problem, toggle: () => void toggle() };
}
