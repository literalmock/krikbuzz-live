import {
  type Ball,
  ballLabel,
  describe,
  type InningsSummary,
  plural,
  surname,
} from "@krikbuzz/shared";
import { type ReactNode, useState } from "react";
import type { LiveMatch } from "../live/match-store.ts";
import { BallMarker } from "./BallMarker.tsx";
import { codeOf, groupByOver } from "./describe.ts";

function FeedBall({ ball, line, isNew }: { ball: Ball; line: string | undefined; isNew: boolean }) {
  return (
    <li className={`card feed-ball${isNew ? " arriving" : ""}`}>
      <span aria-hidden="true">
        <BallMarker ball={ball} />
      </span>
      <div>
        <h3>
          <span>
            {ballLabel(ball)} · {surname(ball.bowler)} to {surname(ball.striker)}
          </span>
          <span className="feed-tags">
            {ball.wicket && <span className="feed-out">OUT</span>}
            {line && (
              <span className="feed-ai">
                AI<span className="sr-only"> commentary</span>
              </span>
            )}
          </span>
        </h3>
        <p>{line ?? describe(ball)}</p>
      </div>
    </li>
  );
}

/** Open while the innings has only just ended. After that it stays as the fan leaves it. */
function SummaryCard({ summary, match }: { summary: InningsSummary; match: LiveMatch }) {
  const { state, run } = match;
  const current = state.innings.at(-1);
  const fresh = state.result !== null || (current?.legalBalls ?? 0) < 12;
  const [open, setOpen] = useState(fresh);
  const earlier = summary.run !== run;
  return (
    <details
      className="card summary"
      open={open}
      onToggle={({ currentTarget }) => setOpen(currentTarget.open)}
    >
      <summary>
        <span className="summary-title">
          {earlier ? "Last match: " : ""}
          {summary.battingTeam} innings
        </span>
        <span className="feed-tags">
          {summary.source === "ai" && (
            <span className="feed-ai">
              AI<span className="sr-only"> summary</span>
            </span>
          )}
          <span className="mono">{summary.score}</span>
        </span>
      </summary>
      <p>{summary.summary}</p>
      <h3>Highlights</h3>
      <ol>
        {summary.highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ol>
    </details>
  );
}

export function Feed({
  match,
  latest,
  commentary,
  summary,
  onLoadEarlier,
  alerts,
}: {
  match: LiveMatch;
  latest: Ball | null;
  /** AI lines by the seq of their ball. */
  commentary: ReadonlyMap<number, string>;
  summary: InningsSummary | null;
  onLoadEarlier: () => Promise<void>;
  /** The switch for wicket alerts. */
  alerts: ReactNode;
}) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function loadEarlier() {
    setLoading(true);
    setFailed(false);
    await onLoadEarlier().catch(() => setFailed(true));
    setLoading(false);
  }

  const overs = groupByOver(match.balls);
  const current = overs[0];
  return (
    <section className="feed" aria-labelledby="feed-title">
      <header className="panel-title">
        <h2 id="feed-title">Ball-by-ball feed</h2>
        {current && (
          <p>
            Over {current.over} {current.finished ? "finished" : "in progress"}
          </p>
        )}
      </header>
      {alerts}
      {summary && (
        <SummaryCard key={`${summary.run}-${summary.innings}`} summary={summary} match={match} />
      )}
      {!current && (
        <p className="card empty">The first ball is on its way. Every ball will be listed here.</p>
      )}
      {overs.map(({ key, innings, over, battingTeam, finished, balls }) => {
        const total = match.state.innings[innings - 1]?.overs.find((o) => o.over === over);
        const score = balls[0]?.score;
        return (
          <section key={key} aria-label={`${battingTeam}, over ${over}`}>
            {finished && (
              <p className="over-end">
                <span>
                  End of over {over}
                  {total && ` · ${plural(total.runs, "run")}`}
                </span>
                {score && (
                  <span className="mono">
                    {codeOf(battingTeam)} {score.runs}/{score.wickets}
                  </span>
                )}
              </p>
            )}
            <ol>
              {balls.map((ball) => (
                <FeedBall
                  key={ball.seq}
                  ball={ball}
                  line={commentary.get(ball.seq)}
                  isNew={ball.seq === latest?.seq}
                />
              ))}
            </ol>
          </section>
        );
      })}
      {match.hasEarlier ? (
        <div className="feed-more">
          {failed && (
            <p className="form-error" role="alert">
              Earlier overs did not load. Check your connection.
            </p>
          )}
          <button type="button" className="button-quiet" disabled={loading} onClick={loadEarlier}>
            {loading ? "Loading…" : failed ? "Try again" : "Show earlier overs"}
          </button>
        </div>
      ) : (
        current && <p className="feed-end">Start of the match</p>
      )}
    </section>
  );
}
