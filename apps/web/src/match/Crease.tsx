import { currentInnings, formatOvers, type MatchState } from "@krikbuzz/shared";
import { plural, surname } from "./describe.ts";

/** The two batters and the bowler in play now. */
export function Crease({ state }: { state: MatchState }) {
  const innings = currentInnings(state);
  const { striker, nonStriker } = innings;
  // Kept in batting order, so the rows do not swap places on every single.
  const batters = innings.batters.filter(({ name }) => name === striker || name === nonStriker);
  const bowlerName = innings.bowler ?? innings.overs.at(-1)?.bowler;
  const bowler = innings.bowlers.find(({ name }) => name === bowlerName);

  return (
    <div className="crease">
      <ul>
        {batters.map(({ name, runs, balls }) => (
          <li key={name} className={name === striker ? "on-strike" : undefined}>
            <span>
              {surname(name)}
              {name === striker && (
                <>
                  <span aria-hidden="true">*</span>
                  <span className="sr-only"> on strike</span>
                </>
              )}
            </span>
            <span className="mono" aria-hidden="true">
              {runs} ({balls})
            </span>
            <span className="sr-only">
              {plural(runs, "run")} from {plural(balls, "ball")}
            </span>
          </li>
        ))}
      </ul>
      {bowler && (
        <p>
          <span className="crease-role">Bowling</span>
          <span className="crease-bowler">{surname(bowler.name)}</span>
          <span className="mono" aria-hidden="true">
            {formatOvers(bowler.legalBalls)}-{bowler.maidens}-{bowler.runs}-{bowler.wickets}
          </span>
          <span className="sr-only">
            {formatOvers(bowler.legalBalls)} overs, {plural(bowler.maidens, "maiden")},{" "}
            {plural(bowler.runs, "run")}, {plural(bowler.wickets, "wicket")}
          </span>
        </p>
      )}
    </div>
  );
}
