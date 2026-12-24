import type { Ball } from "@krikbuzz/shared";
import { useState } from "react";
import type { LiveMatch } from "../live/match-store.ts";
import { BallMarker } from "./BallMarker.tsx";
import { ballLabel, describe, groupByOver, markerOf, plural } from "./describe.ts";

function FeedBall({ ball, isNew }: { ball: Ball; isNew: boolean }) {
  const { tone } = markerOf(ball);
  const big = tone === "wicket" || tone === "four" || tone === "six";
  return (
    <li className={`feed-ball${big ? ` feed-${tone}` : ""}${isNew ? " feed-new" : ""}`}>
      <span className="feed-label num">{ballLabel(ball)}</span>
      <span aria-hidden="true">
        <BallMarker ball={ball} />
      </span>
      <p>
        <strong>{describe(ball)}</strong>
        <span className="feed-who">
          {ball.bowler} to {ball.striker}
        </span>
      </p>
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

  if (match.balls.length === 0) {
    return <p className="empty">The first ball is on its way. Every ball will be listed here.</p>;
  }
  return (
    <section className="section" aria-labelledby="feed-title">
      <h2 id="feed-title" className="section-title">
        Ball by ball
      </h2>
      {groupByOver(match.balls).map(({ key, innings, over, battingTeam, balls }) => {
        const total = match.state.innings[innings - 1]?.overs.find((o) => o.over === over);
        const score = balls[0]?.score;
        return (
          <section key={key} className="feed-over" aria-label={`${battingTeam}, over ${over}`}>
            <h3>
              <span>Over {over}</span>
              {total && <span className="feed-over-runs">{plural(total.runs, "run")}</span>}
              {score && (
                <span className="feed-over-score num">
                  {battingTeam} {score.runs}/{score.wickets}
                </span>
              )}
            </h3>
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
          {failed && <p role="alert">Earlier overs did not load. Check your connection.</p>}
          <button type="button" className="button-quiet" disabled={loading} onClick={loadEarlier}>
            {loading ? "Loading…" : failed ? "Try again" : "Show earlier overs"}
          </button>
        </div>
      ) : (
        <p className="feed-end">Start of the match</p>
      )}
    </section>
  );
}
