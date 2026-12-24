import { currentInnings, scoreOf } from "@krikbuzz/shared";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccountPanel } from "./account/AccountPanel.tsx";
import { restoreSession, useSession } from "./account/session.ts";
import type { FeedStatus } from "./live/feed.ts";
import { MatchStore } from "./live/match-store.ts";
import { announcementFor, chaseOf, codeOf } from "./match/describe.ts";
import { Feed } from "./match/Feed.tsx";
import { Scoreboard } from "./match/Scoreboard.tsx";
import { Scorecard } from "./match/Scorecard.tsx";
import { useHash, useMediaQuery, useScrolledPast } from "./ui/hooks.ts";
import { Tabs } from "./ui/Tabs.tsx";
import { ThemeButton } from "./ui/ThemeButton.tsx";

/** Predict, Chat and Ask join these tabs when they are built. */
const TABS = [
  { id: "feed", label: "Feed" },
  { id: "scorecard", label: "Scorecard" },
] as const;

const STATUS: Record<FeedStatus, string> = {
  connecting: "Connecting",
  live: "Live",
  reconnecting: "Reconnecting",
  "catching-up": "Catching up",
};

const store = new MatchStore("demo");
const showFeed = () => {
  window.location.hash = "feed";
};

export function App() {
  const { match, status, problem, latest } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  );
  const session = useSession();
  const hash = useHash();
  const wide = useMediaQuery("(min-width: 60rem)");
  const [board, setBoard] = useState<HTMLElement | null>(null);
  const boardGone = useScrolledPast(board);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => void restoreSession(), []);

  const view = hash === "account" || hash === "scorecard" ? hash : "feed";
  const connection = problem === "unreachable" ? "reconnecting" : status;
  const innings = match && currentInnings(match.state);
  const score = innings && scoreOf(innings);
  const chase = innings && chaseOf(innings);

  // A new section starts at its top, not wherever the last one was scrolled to.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the section changes.
  useEffect(() => {
    if (boardGone) content.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [view]);

  const loading = (
    <div className="bones" aria-hidden="true">
      {[1, 2, 3, 4].map((n) => (
        <span key={n} className="bone" />
      ))}
    </div>
  );
  const feed = match ? (
    <Feed match={match} latest={latest} onLoadEarlier={store.loadEarlier} />
  ) : (
    loading
  );
  const scorecard = match ? <Scorecard state={match.state} /> : loading;
  const account = <AccountPanel onDone={showFeed} />;

  return (
    <>
      <header className={`topbar${boardGone ? " topbar-score" : ""}`}>
        <div className="topbar-row">
          <div className="topbar-left">
            <a className="wordmark" href="#feed" aria-label="Krikbuzz Live">
              KRIKBUZZ
            </a>
            {match && innings && score && (
              <>
                <span className="topbar-teams mono">
                  {codeOf(match.state.teams[0].name)} vs {codeOf(match.state.teams[1].name)}
                  <span className="wide-only"> · T20</span>
                </span>
                {/* The scoreboard has the same numbers for screen readers. */}
                <span className="pinned mono" aria-hidden="true">
                  {codeOf(innings.battingTeam)} {score.runs}/{score.wickets}
                </span>
                <span className="pinned pinned-overs mono" aria-hidden="true">
                  {score.overs}
                </span>
                {chase && (
                  <span className="pinned-need mono" aria-hidden="true">
                    Need {chase.runs} from {chase.balls}
                  </span>
                )}
              </>
            )}
          </div>
          <p className={`connection connection-${connection}`} role="status">
            {STATUS[connection]}
          </p>
          <a className="account-link" href="#account">
            <span>{session ? session.user.name : "Log in"}</span>
          </a>
          <ThemeButton />
        </div>
      </header>

      {match && (
        <p className="sr-only" aria-live="polite">
          {latest && announcementFor(latest, match.state)}
        </p>
      )}

      <main>
        {match ? (
          <Scoreboard match={match} latest={latest} ref={setBoard} />
        ) : (
          <div className="board-area">
            {problem === "not-started" ? (
              <div className="board board-message" role="status">
                <h1>The match has not started yet</h1>
                <p>The score will appear here with the first ball.</p>
              </div>
            ) : problem ? (
              <div className="board board-message" role="alert">
                <h1>Can't reach the match</h1>
                <p>Check your connection. We keep trying every few seconds.</p>
                <button type="button" className="button-main" onClick={store.retry}>
                  Try now
                </button>
              </div>
            ) : (
              <div className="board board-message">
                <h1 className="sr-only">Loading the match</h1>
                <span className="bone bone-line" />
                <span className="bone bone-score" />
                <span className="bone bone-line" />
              </div>
            )}
          </div>
        )}

        {!wide && view !== "account" && (
          <div className="tabbar">
            <Tabs
              label="Match centre sections"
              tabs={TABS}
              selected={view}
              onSelect={(id) => {
                window.location.hash = id;
              }}
            />
          </div>
        )}

        <div className="content" ref={content}>
          {wide ? (
            <>
              <div>{feed}</div>
              <aside>{view === "account" ? account : scorecard}</aside>
            </>
          ) : view === "account" ? (
            account
          ) : (
            <div id={`panel-${view}`} role="tabpanel" aria-labelledby={`tab-${view}`}>
              {view === "feed" ? feed : scorecard}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
