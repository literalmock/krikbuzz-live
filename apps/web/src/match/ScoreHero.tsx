import { type Ball, currentInnings, formatOvers, scoreOf } from "@krikbuzz/shared";
import type { Ref } from "react";
import type { LiveMatch } from "../live/match-store.ts";
import { BallMarker } from "./BallMarker.tsx";
import { chaseOf, plural } from "./describe.ts";

/** The one sentence that says how the match stands. */
export function situation(match: LiveMatch): string | null {
  const { state, previousResult } = match;
  if (state.result) return state.result.text;
  const innings = currentInnings(state);
  const chase = chaseOf(innings);
  if (chase) {
    return `${innings.battingTeam} need ${plural(chase.runs, "run")} from ${plural(chase.balls, "ball")}`;
  }
  return previousResult && `Last match: ${previousResult.text}`;
}

export function ScoreHero({
  match,
  latest,
  ref,
}: {
  match: LiveMatch;
  latest: Ball | null;
  ref: Ref<HTMLElement>;
}) {
  const { state, balls } = match;
  const innings = currentInnings(state);
  const score = scoreOf(innings);
  const chase = chaseOf(innings);
  const first = innings.number === 2 ? state.innings[0] : undefined;
  const last = balls.at(-1);
  const thisOver = balls.filter(
    (ball) => ball.innings === last?.innings && ball.over === last.over && ball.run === last.run,
  );
  const sentence = situation(match);

  return (
    <section className="hero" aria-labelledby="match-title" ref={ref}>
      <div className="wrap">
        <h1 id="match-title" className="hero-title">
          {state.teams[0].name} v {state.teams[1].name}
        </h1>
        {first && (
          <p className="hero-first">
            <span>{first.battingTeam}</span>
            <span className="num">
              {first.runs}/{first.wickets} ({formatOvers(first.legalBalls)})
            </span>
          </p>
        )}
        <div className="hero-main">
          <p className="hero-score">
            <span className="hero-team">{innings.battingTeam}</span>
            <span className="hero-total num">
              {score.runs}/{score.wickets}
            </span>
            <span className="hero-overs num">{score.overs} overs</span>
          </p>
          <dl className="hero-rates">
            <div>
              <dt>Run rate</dt>
              <dd className="num">{score.runRate.toFixed(2)}</dd>
            </div>
            {chase && (
              <div>
                <dt>Needed</dt>
                <dd className="num">{chase.rate.toFixed(2)}</dd>
              </div>
            )}
            {score.target !== null && (
              <div>
                <dt>Target</dt>
                <dd className="num">{score.target}</dd>
              </div>
            )}
          </dl>
        </div>
        {sentence && <p className="hero-situation">{sentence}</p>}
        {last && (
          <div className="hero-over">
            <h2>Over {last.over}</h2>
            <ol>
              {thisOver.map((ball) => (
                <li key={ball.seq}>
                  <BallMarker ball={ball} isNew={ball.seq === latest?.seq} />
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
