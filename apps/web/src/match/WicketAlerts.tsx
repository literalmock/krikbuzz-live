import type { Alerts } from "../live/wicket-alerts.ts";

const HINT = {
  off: "Get a notification when one falls",
  on: "On for this device",
  blocked: "Blocked. Allow notifications for this site in your browser's settings.",
};

/** The switch for wicket notifications. Not shown where they cannot work. */
export function WicketAlerts({ state, busy, problem, toggle }: Alerts) {
  if (state === "unavailable") return null;
  return (
    <section className="card alerts" aria-labelledby="alerts-title">
      <div>
        <h3 id="alerts-title">Wicket alerts</h3>
        <p role="status">{HINT[state]}</p>
      </div>
      {state !== "blocked" && (
        <button
          type="button"
          className="button-quiet"
          disabled={busy}
          aria-describedby="alerts-title"
          onClick={toggle}
        >
          {busy ? "One moment…" : state === "on" ? "Turn off" : "Turn on"}
        </button>
      )}
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
