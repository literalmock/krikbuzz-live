import { currentInnings, scoreOf } from "@krikbuzz/shared";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccountPanel } from "./account/AccountPanel.tsx";
import { restoreSession, useSession } from "./account/session.ts";
import { type Answered, AskPanel } from "./ask/AskPanel.tsx";
import { ChatPanel } from "./chat/ChatPanel.tsx";
import type { FeedStatus } from "./live/feed.ts";
import { MatchStore } from "./live/match-store.ts";
import { useWicketAlerts } from "./live/wicket-alerts.ts";
import { announcementFor, chaseOf, codeOf } from "./match/describe.ts";
import { Feed } from "./match/Feed.tsx";
import { Scoreboard } from "./match/Scoreboard.tsx";
import { Scorecard } from "./match/Scorecard.tsx";
import { WicketAlerts } from "./match/WicketAlerts.tsx";
import { PredictPanel } from "./predict/PredictPanel.tsx";
import { useHash, useMediaQuery, useScrolledPast } from "./ui/hooks.ts";
import { Tabs } from "./ui/Tabs.tsx";
import { ThemeButton } from "./ui/ThemeButton.tsx";

const TABS = [
  { id: "feed", label: "Feed" },
  { id: "scorecard", label: "Scorecard" },
  { id: "predict", label: "Predict" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask" },
] as const;
type View = (typeof TABS)[number]["id"];
const isView = (hash: string): hash is View => TABS.some(({ id }) => id === hash);

const MATCH_ID = "demo";

const STATUS: Record<FeedStatus, string> = {
  connecting: "Connecting",
  live: "Live",
  reconnecting: "Reconnecting",
  "catching-up": "Catching up",
};

/** "14:32", or with the date if it was not today. */
function timeOf(ms: number): string {
  const date = new Date(ms);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString([], { timeStyle: "short", ...(!today && { dateStyle: "medium" }) });
}

const store = new MatchStore(MATCH_ID);
const show = (view: View) => {
  window.location.hash = view;
};

export function App() {
  const { match, savedAt, status, problem, latest, leaderboard, chat, commentary, summary } =
    useSyncExternalStore(store.subscribe, store.getSnapshot);
  const session = useSession();
  const alerts = useWicketAlerts(MATCH_ID);
  const hash = useHash();
  const wide = useMediaQuery("(min-width: 60rem)");
  const [board, setBoard] = useState<HTMLElement | null>(null);
  const boardGone = useScrolledPast(board);
  // Kept here, so that looking at another tab does not lose the answers.
  const [answers, setAnswers] = useState<Answered[]>([]);
  const content = useRef<HTMLDivElement>(null);

  // Again when the server is back, because a login cannot be checked without it.
  const away = savedAt !== null || problem === "unreachable";
  useEffect(() => {
    if (!away) void restoreSession();
  }, [away]);

  const onAccount = hash === "account";
  const view = isView(hash) ? hash : "feed";
  // Logging in leads back to where the fan was, such as the over they wanted to predict.
  const returnTo = useRef<View>("feed");
  useEffect(() => {
    if (!onAccount) returnTo.current = view;
  }, [onAccount, view]);
  const connection = problem === "unreachable" ? "reconnecting" : status;
  const innings = match && currentInnings(match.state);
  const score = innings && scoreOf(innings);
  const chase = innings && chaseOf(innings);

  // A new section starts at its top, not wherever the last one was scrolled to.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the section changes.
  useEffect(() => {
    // Side by side, the feed stays where it is.
    if (boardGone && (!wide || onAccount))
      content.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [view, onAccount]);

  const loading = (
    <div className="bones" aria-hidden="true">
      {[1, 2, 3, 4].map((n) => (
        <span key={n} className="bone" />
      ))}
    </div>
  );
  const feed = match ? (
    <Feed
      match={match}
      latest={latest}
      commentary={commentary}
      summary={summary}
      onLoadEarlier={store.loadEarlier}
      alerts={savedAt === null && <WicketAlerts {...alerts} />}
    />
  ) : (
    loading
  );
  const scorecard = match ? <Scorecard state={match.state} /> : loading;
  const predict = match ? (
    <PredictPanel matchId={MATCH_ID} match={match} leaderboard={leaderboard} />
  ) : (
    loading
  );
  const chatPanel = chat ? (
    <ChatPanel matchId={MATCH_ID} messages={chat} onSent={store.addChat} />
  ) : (
    loading
  );
  const ask = (
    <AskPanel
      matchId={MATCH_ID}
      answers={answers}
      onAnswer={(answered) => setAnswers((list) => [answered, ...list].slice(0, 20))}
    />
  );
  const needsNetwork = (what: string) => (
    <p className="card empty">{what} need a connection. They open when you are back online.</p>
  );
  const panels: Record<View, typeof feed> =
    savedAt === null
      ? { feed, scorecard, predict, chat: chatPanel, ask }
      : {
          feed,
          scorecard,
          predict: needsNetwork("Predictions"),
          chat: needsNetwork("Chat messages"),
          ask: needsNetwork("Answers"),
        };
  // On a wide screen the feed always shows, so only the others are tabs.
  const tabs = wide ? TABS.filter(({ id }) => id !== "feed") : TABS;
  const selected = wide && view === "feed" ? "scorecard" : view;
  const tabbed = (
    <div id={`panel-${selected}`} role="tabpanel" aria-labelledby={`tab-${selected}`}>
      {panels[selected]}
    </div>
  );
  const tabList = (
    <Tabs label="Match centre sections" tabs={tabs} selected={selected} onSelect={show} />
  );
  const account = <AccountPanel onDone={() => show(returnTo.current)} />;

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
        {savedAt !== null && (
          <p className="saved-note" role="status">
            Not connected. This is the score saved at {timeOf(savedAt)}.
          </p>
        )}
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

        {!wide && !onAccount && <div className="tabbar">{tabList}</div>}

        <div className="content" ref={content}>
          {wide && <div>{feed}</div>}
          {onAccount ? (
            account
          ) : wide ? (
            <aside>
              {tabList}
              {tabbed}
            </aside>
          ) : (
            tabbed
          )}
        </div>
      </main>
    </>
  );
}
