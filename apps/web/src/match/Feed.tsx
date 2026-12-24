import type { Ball } from "@krikbuzz/shared";
import { useState } from "react";
import type { LiveMatch } from "../live/match-store.ts";
import { BallMarker } from "./BallMarker.tsx";
import { ballLabel, codeOf, describe, groupByOver, plural, surname } from "./describe.ts";

function FeedBall({ ball, isNew }: { ball: Ball; isNew: boolean }) {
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
          {ball.wicket && <span className="feed-out">OUT</span>}
        </h3>
        <p>{describe(ball)}</p>
      </div>
    </li>
  );
}

export function Feed({
  match,
  latest,
  onLoadEarlier,
}: {
  match: LiveMatch;
  latest: Ball | null;
  onLoadEarlier: () => Promise<void>;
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
                <FeedBall key={ball.seq} ball={ball} isNew={ball.seq === latest?.seq} />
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
