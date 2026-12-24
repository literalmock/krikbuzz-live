import { type Ball, currentInnings, scoreOf } from "@krikbuzz/shared";
import { useMatch } from "./live/useMatch.ts";

const STATUS = { connecting: "Connecting…", live: "Live", reconnecting: "Reconnecting…" };

function describe(ball: Ball): string {
  if (ball.wicket) return `OUT! ${ball.wicket.playerOut}, ${ball.wicket.kind}`;
  const runs = `${ball.runs.total} run${ball.runs.total === 1 ? "" : "s"}`;
  return ball.extraType ? `${runs} (${ball.extraType})` : runs;
}

// A plain view that proves the live feed works. Milestone 5 replaces it with the real design.
export function App() {
  const { match, status, failed } = useMatch("demo");
  if (!match) {
    return (
      <main>
        <h1>Krikbuzz Live</h1>
        <p role="status">{failed ? "Can't reach the match. Retrying…" : "Loading the match…"}</p>
      </main>
    );
  }

  const innings = currentInnings(match.state);
  const score = scoreOf(innings);
  return (
    <main>
      <h1>Krikbuzz Live</h1>
      <p role="status">{failed ? "Can't reach the match. Retrying…" : STATUS[status]}</p>
      <h2>
        {innings.battingTeam} {score.runs}/{score.wickets} ({score.overs})
      </h2>
      <p>
        Run rate {score.runRate.toFixed(2)}
        {score.target !== null && ` · Target ${score.target}`}
      </p>
      {match.state.result && <p>{match.state.result.text}</p>}
      <h3>Latest balls</h3>
      <ul>
        {match.recent.map((ball) => (
          <li key={ball.seq}>
            {ball.over - 1}.{ball.ballInOver} {ball.bowler} to {ball.striker}: {describe(ball)}
          </li>
        ))}
      </ul>
    </main>
  );
}
