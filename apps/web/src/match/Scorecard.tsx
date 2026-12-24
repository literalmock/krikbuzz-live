import { formatOvers, type Innings, type MatchState, runRate } from "@krikbuzz/shared";
import { howOut, strikeRate } from "./describe.ts";

function InningsCard({ innings, order }: { innings: Innings; order: string[] }) {
  const { extras, batters, bowlers } = innings;
  const extraRuns = extras.wide + extras.noball + extras.bye + extras.legbye;
  const toBat = order.slice(batters.length);
  const id = `innings-${innings.number}`;
  return (
    <section className="innings" aria-labelledby={id}>
      <h2 id={id} className="panel-title">
        <span>{innings.battingTeam}</span>
        <span className="mono">
          {innings.runs}/{innings.wickets} ({formatOvers(innings.legalBalls)})
        </span>
      </h2>
      <div className="card">
        <table className="figures">
          <thead>
            <tr>
              <th scope="col">Batter</th>
              <th scope="col">
                <abbr title="Runs">R</abbr>
              </th>
              <th scope="col">
                <abbr title="Balls faced">B</abbr>
              </th>
              <th scope="col">4s</th>
              <th scope="col">6s</th>
              <th scope="col">
                <abbr title="Strike rate">SR</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {batters.map((batter) => (
              <tr key={batter.name}>
                <th scope="row">
                  <span className="name">{batter.name}</span>
                  <span className="how-out">{howOut(batter)}</span>
                </th>
                <td className="strong">{batter.runs}</td>
                <td>{batter.balls}</td>
                <td>{batter.fours}</td>
                <td>{batter.sixes}</td>
                <td>{strikeRate(batter.runs, batter.balls)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="card-lines">
          <div>
            <dt>Extras</dt>
            <dd>
              <strong>{extraRuns}</strong> (wides {extras.wide}, no-balls {extras.noball}, byes{" "}
              {extras.bye}, leg byes {extras.legbye})
            </dd>
          </div>
          {toBat.length > 0 && (
            <div>
              <dt>{innings.complete ? "Did not bat" : "Still to bat"}</dt>
              <dd>{toBat.join(", ")}</dd>
            </div>
          )}
        </dl>
      </div>
      {bowlers.length > 0 && (
        <table className="card figures">
          <thead>
            <tr>
              <th scope="col">Bowler</th>
              <th scope="col">
                <abbr title="Overs">O</abbr>
              </th>
              <th scope="col">
                <abbr title="Maidens">M</abbr>
              </th>
              <th scope="col">
                <abbr title="Runs">R</abbr>
              </th>
              <th scope="col">
                <abbr title="Wickets">W</abbr>
              </th>
              <th scope="col">
                <abbr title="Economy: runs per over">Econ</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {bowlers.map((bowler) => (
              <tr key={bowler.name}>
                <th scope="row">
                  <span className="name">{bowler.name}</span>
                </th>
                <td>{formatOvers(bowler.legalBalls)}</td>
                <td>{bowler.maidens}</td>
                <td>{bowler.runs}</td>
                <td className="strong">{bowler.wickets}</td>
                <td>{runRate(bowler.runs, bowler.legalBalls).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Both innings, with the one being played first. */
export function Scorecard({ state }: { state: MatchState }) {
  return state.innings.toReversed().map((innings) => {
    const team = state.teams.find(({ name }) => name === innings.battingTeam);
    return <InningsCard key={innings.number} innings={innings} order={team?.players ?? []} />;
  });
}
