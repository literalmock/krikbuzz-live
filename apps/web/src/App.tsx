import { currentInnings, scoreOf } from "@krikbuzz/shared";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AccountPanel } from "./account/AccountPanel.tsx";
import { restoreSession, useSession } from "./account/session.ts";
import type { FeedStatus } from "./live/feed.ts";
import { MatchStore } from "./live/match-store.ts";
import { Crease } from "./match/Crease.tsx";
import { announcementFor } from "./match/describe.ts";
import { Feed } from "./match/Feed.tsx";
import { Scorecard } from "./match/Scorecard.tsx";
import { ScoreHero } from "./match/ScoreHero.tsx";
import { useHash, useMediaQuery, useScrolledPast } from "./ui/hooks.ts";
import { BallMark } from "./ui/icons.tsx";
import { Tabs } from "./ui/Tabs.tsx";

const TABS = [
  { id: "live", label: "Live" },
  { id: "scorecard", label: "Scorecard" },
] as const;

const STATUS: Record<FeedStatus, string> = {
  connecting: "Connecting",
  live: "Live",
  reconnecting: "Reconnecting",
};

const store = new MatchStore("demo");

export function App() {
  const { match, status, failed, latest } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  );
  const session = useSession();
  const hash = useHash();
  const wide = useMediaQuery("(min-width: 60rem)");
  const [hero, setHero] = useState<HTMLElement | null>(null);
  const heroGone = useScrolledPast(hero);

  useEffect(() => void restoreSession(), []);

  const onAccount = hash === "account";
  const tab = hash === "scorecard" ? "scorecard" : "live";
  const connection = failed ? "reconnecting" : status;
  const innings = match && currentInnings(match.state);
  const score = innings && scoreOf(innings);

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <a className="wordmark" href="#live">
            <BallMark />
            <span>Krikbuzz Live</span>
          </a>
          <p className={`connection connection-${connection}`} role="status">
            {STATUS[connection]}
          </p>
          <a className="account-link" href="#account">
            {session ? session.user.name : "Log in"}
          </a>
        </div>
      </header>

      {match && (
        <p className="sr-only" aria-live="polite">
          {latest && announcementFor(latest, match.state)}
        </p>
      )}

      {match && innings && score && (
        <div className={`pinned${heroGone ? " pinned-shown" : ""}`} aria-hidden="true">
          <div className="wrap">
            <span className="pinned-team">{innings.battingTeam}</span>
            <strong className="num">
              {score.runs}/{score.wickets}
            </strong>
            <span className="num">({score.overs})</span>
            {status !== "live" && <span className="pinned-late">{STATUS[status]}</span>}
          </div>
        </div>
      )}

      <main>
        {match ? (
          <ScoreHero match={match} latest={latest} ref={setHero} />
        ) : (
          <div className="hero hero-loading">
            <div className="wrap">
              {failed ? (
                <div role="alert">
                  <h1>Can't reach the match</h1>
                  <p>Check your connection. We keep trying every few seconds.</p>
                  <button type="button" className="button-main" onClick={store.retry}>
                    Try now
                  </button>
                </div>
              ) : (
                <>
                  <h1 className="sr-only">Loading the match</h1>
                  <span className="bone bone-line" />
                  <span className="bone bone-score" />
                  <span className="bone bone-line" />
                </>
              )}
            </div>
          </div>
        )}

        {!wide && !onAccount && (
          <div className="tabbar">
            <Tabs
              label="Match sections"
              tabs={TABS}
              selected={tab}
              onSelect={(id) => {
                window.location.hash = id;
              }}
            />
          </div>
        )}

        <div className={`wrap content${wide ? " content-wide" : ""}`}>
          {onAccount && (
            <AccountPanel
              onDone={() => {
                window.location.hash = "live";
              }}
            />
          )}
          {!onAccount && (wide || tab === "live") && (
            <div
              className="panel"
              {...(!wide && {
                id: "panel-live",
                role: "tabpanel",
                "aria-labelledby": "tab-live",
              })}
            >
              {match ? (
                <>
                  <Crease state={match.state} />
                  <Feed match={match} latest={latest} onLoadEarlier={store.loadEarlier} />
                </>
              ) : (
                <Bones />
              )}
            </div>
          )}
          {(wide || (!onAccount && tab === "scorecard")) && (
            <div
              className="panel"
              {...(!wide && {
                id: "panel-scorecard",
                role: "tabpanel",
                "aria-labelledby": "tab-scorecard",
              })}
            >
              {match ? <Scorecard state={match.state} /> : <Bones />}
            </div>
          )}
        </div>
      </main>
    </>
  );
}

/** Grey shapes where rows will be, so the page does not jump when they arrive. */
function Bones() {
  return (
    <div className="bones" aria-hidden="true">
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <span key={n} className="bone" />
      ))}
    </div>
  );
}
