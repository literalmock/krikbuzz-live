import { currentInnings, formatOvers, type MatchState, runRate } from "@krikbuzz/shared";
import { BatIcon } from "../ui/icons.tsx";
import { strikeRate } from "./describe.ts";

/** The two batters and the bowler in play now. */
export function Crease({ state }: { state: MatchState }) {
  const innings = currentInnings(state);
  const { striker, nonStriker } = innings;
  // Kept in batting order, so the rows do not swap places on every single.
  const batters = innings.batters.filter(({ name }) => name === striker || name === nonStriker);
  const bowlerName = innings.bowler ?? innings.overs.at(-1)?.bowler;
  const bowler = innings.bowlers.find(({ name }) => name === bowlerName);

  return (
    <section className="section" aria-labelledby="crease-title">
      <h2 id="crease-title" className="sr-only">
        At the crease
      </h2>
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
                {batter.name === striker && (
                  <span className="on-strike">
                    <BatIcon />
                    <span className="sr-only">on strike</span>
                  </span>
                )}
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
      {bowler && (
        <table className="figures">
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
            <tr>
              <th scope="row">
                <span className="name">{bowler.name}</span>
              </th>
              <td>{formatOvers(bowler.legalBalls)}</td>
              <td>{bowler.maidens}</td>
              <td>{bowler.runs}</td>
              <td className="strong">{bowler.wickets}</td>
              <td>{runRate(bowler.runs, bowler.legalBalls).toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </section>
  );
}
