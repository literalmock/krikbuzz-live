import {
  type Ball,
  currentInnings,
  formatOvers,
  OVERS_PER_INNINGS,
  plural,
  scoreOf,
} from "@krikbuzz/shared";
import type { Ref } from "react";
import type { LiveMatch } from "../live/match-store.ts";
import { BallMarker } from "./BallMarker.tsx";
import { Crease } from "./Crease.tsx";
import { chaseOf, codeOf, projectedOf } from "./describe.ts";

/** The one sentence that says how the match stands. */
function situation({ state, previousResult }: LiveMatch): string | null {
  if (state.result) return state.result.text;
  const chase = chaseOf(currentInnings(state));
  if (chase) return `Need ${plural(chase.runs, "run")} from ${plural(chase.balls, "ball")}`;
  return previousResult && `Last match: ${previousResult.text}`;
}

export function Scoreboard({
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
  const projected = projectedOf(innings);
  const first = innings.number === 2 ? state.innings[0] : undefined;
  const last = balls.at(-1);
  const thisOver = balls.filter(
    (ball) => ball.innings === last?.innings && ball.over === last.over && ball.run === last.run,
  );
  const overGoesOn = thisOver.filter((ball) => ball.legal).length < 6 && !innings.complete;
  const sentence = situation(match);

  return (
    <section className="board-area" aria-labelledby="match-title" ref={ref}>
      <h1 id="match-title" className="sr-only">
        {state.teams[0].name} v {state.teams[1].name}
      </h1>
      <div className="board">
        <div className="board-main">
          <p className="board-team">
            <span>{innings.battingTeam}</span>
            <span className="badge">
              {innings.number === 1 ? "1st inn" : "2nd inn"}
              <span className="wide-only">ings</span>
            </span>
          </p>
          <p className="board-score">
            <span className="board-total">
              {score.runs}/{score.wickets}
            </span>
            <span className="board-overs">
              {score.overs}
              <span className="wide-only"> OV</span>
              <span className="sr-only"> overs</span>
            </span>
          </p>
        </div>
        <dl className="board-rates">
          <div>
            <dt>
              <abbr title="Current run rate">CRR</abbr>
            </dt>
            <dd>{score.runRate.toFixed(2)}</dd>
          </div>
          {projected !== null && (
            <div className="board-ahead">
              <dt>
                <abbr title="Projected total at this run rate">PROJ</abbr>
              </dt>
              <dd>{projected}</dd>
            </div>
          )}
          {chase && (
            <div className="board-ahead">
              <dt>
                <abbr title="Required run rate">RRR</abbr>
              </dt>
              <dd>{chase.rate.toFixed(2)}</dd>
            </div>
          )}
        </dl>
        {last && (
          <div className="board-over">
            <h2>Over {last.over}</h2>
            <ol>
              {thisOver.map((ball) => (
                <li key={ball.seq}>
                  <BallMarker ball={ball} isNew={ball.seq === latest?.seq} />
                </li>
              ))}
              {overGoesOn && (
                <li className="marker marker-next" aria-hidden="true">
                  ·
                </li>
              )}
            </ol>
          </div>
        )}
        {sentence && (
          <p className={`board-situation${chase || state.result ? "" : " board-previous"}`}>
            <span>{sentence}</span>
            {first && (
              <span className="mono">
                {codeOf(first.battingTeam)} {first.runs}/{first.wickets}
                {first.legalBalls < OVERS_PER_INNINGS * 6 && ` (${formatOvers(first.legalBalls)})`}
              </span>
            )}
          </p>
        )}
        <Crease state={state} />
      </div>
    </section>
  );
}
