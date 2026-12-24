import {
  BUCKETS,
  type Bucket,
  type LeaderboardRow,
  type MatchState,
  nextOver,
  type OverRef,
  type OverStatus,
  overStatus,
  type Prediction,
  pointsFor,
} from "@krikbuzz/shared";
import { type FormEvent, useState } from "react";
import { type Session, useSession } from "../account/session.ts";
import type { Leaderboard, LiveMatch } from "../live/match-store.ts";
import { plural } from "../match/describe.ts";
import { usePredictions } from "./usePredictions.ts";

const range = (bucket: Bucket) => bucket.replace("-", "–");

/** "over 8", or "over 1, next match" when it is not in the innings being played. */
function nameOf({ run, innings, over }: OverRef, match: LiveMatch): string {
  if (run !== match.run) return `over ${over}, next match`;
  if (innings === match.state.innings.length) return `over ${over}`;
  return `over ${over}, ${innings === 1 ? "1st" : "2nd"} innings`;
}

function PickCard({
  match,
  offered,
  session,
  picked,
  loading,
  onPick,
}: {
  match: LiveMatch;
  offered: OverRef;
  session: Session | null;
  /** The pick already made for this over. */
  picked: Bucket | undefined;
  loading: boolean;
  onPick: (bucket: Bucket) => Promise<void>;
}) {
  const [choice, setChoice] = useState<Bucket | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!choice) return;
    setSaving(true);
    await onPick(choice);
    setSaving(false);
  }

  return (
    <form className="card pick" onSubmit={submit} aria-labelledby="pick-title">
      <header>
        <div>
          <h2 id="pick-title">Predict {nameOf(offered, match)}</h2>
          <p>Total runs including extras. Locks on ball {offered.over - 1}.1.</p>
        </div>
        <span className={`pick-status mono${picked ? "" : " pick-open"}`}>
          {picked ? "PICKED" : "OPEN"}
        </span>
      </header>
      <fieldset disabled={!session || loading || saving || picked !== undefined}>
        <legend className="sr-only">Runs in {nameOf(offered, match)}</legend>
        {BUCKETS.map((bucket) => (
          <label key={bucket} className="bucket">
            <input
              type="radio"
              name="bucket"
              value={bucket}
              checked={(picked ?? choice) === bucket}
              onChange={() => setChoice(bucket)}
            />
            <span>
              {range(bucket)}
              <span className="sr-only"> runs</span>
            </span>
          </label>
        ))}
      </fieldset>
      <footer>
        {picked ? (
          <p>You picked {range(picked)}. Points come when the over ends.</p>
        ) : (
          <>
            <p>10 pts exact · 3 pts adjacent</p>
            {session ? (
              <button type="submit" className="button-main" disabled={!choice || loading || saving}>
                {saving ? "Saving…" : choice ? `Lock ${range(choice)}` : "Pick a range"}
              </button>
            ) : (
              <a className="button-main" href="#account">
                Log in to predict
              </a>
            )}
          </>
        )}
      </footer>
    </form>
  );
}

function outcome({ bucket }: Prediction, status: OverStatus): string {
  switch (status.is) {
    case "upcoming":
      return "Not started";
    case "playing":
      return `${plural(status.runs, "run")} so far`;
    case "finished":
      return `${plural(status.runs, "run")} · +${pointsFor(bucket, status.runs)} pts`;
    case "never bowled":
      return "Not bowled";
  }
}

function MyPicks({ predictions, match }: { predictions: Prediction[]; match: LiveMatch }) {
  const statusOf = (p: Prediction, state: MatchState): OverStatus =>
    p.run === match.run ? overStatus(state, p.innings, p.over) : { is: "upcoming" };
  // Worked out here from the balls, so a result shows with the over's last ball.
  const picks = predictions.map((pick) => ({ pick, status: statusOf(pick, match.state) }));
  const points = picks.reduce(
    (sum, { pick, status }) =>
      sum + (status.is === "finished" ? pointsFor(pick.bucket, status.runs) : 0),
    0,
  );
  return (
    <section aria-labelledby="picks-title">
      <header className="list-title">
        <h2 id="picks-title">Your picks</h2>
        <p className="mono">{points} pts</p>
      </header>
      <ol className="card rows">
        {picks.map(({ pick, status }) => (
          <li key={`${pick.run}-${pick.innings}-${pick.over}`}>
            <span className="row-name">
              {nameOf(pick, match).replace("over", "Over")}
              <span className="row-pick">{range(pick.bucket)}</span>
            </span>
            <span className="mono">{outcome(pick, status)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Board({ rows }: { rows: LeaderboardRow[] | null }) {
  return (
    <section aria-labelledby="board-title">
      <header className="list-title">
        <h2 id="board-title">Match leaderboard</h2>
        <p>This match</p>
      </header>
      {rows && rows.length > 0 ? (
        <ol className="card rows">
          {rows.map(({ rank, name, points, exact }, i) => (
            // Two fans can share a name and a rank.
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no other identity.
            <li key={i}>
              <span className={`mono rank${rank === 1 ? " rank-first" : ""}`}>#{rank}</span>
              <span className="row-name">{name}</span>
              <span className="mono">
                {points} pts · {exact} exact
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="card empty">
          {rows
            ? "No points yet. The first come when a predicted over ends."
            : "The leaderboard has not loaded. It will appear after the next over."}
        </p>
      )}
    </section>
  );
}

export function PredictPanel({
  matchId,
  match,
  leaderboard,
}: {
  matchId: string;
  match: LiveMatch;
  leaderboard: Leaderboard | null;
}) {
  const session = useSession();
  const { predictions, failed, reload, predict, find } = usePredictions(
    matchId,
    match.run,
    session,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const offered = nextOver(match.state, match.run);

  return (
    <div className="predict">
      <PickCard
        // A choice belongs to one over, so it does not carry over to the next.
        key={`${offered.run}-${offered.innings}-${offered.over}`}
        match={match}
        offered={offered}
        session={session}
        picked={session ? find(offered)?.bucket : undefined}
        loading={session !== null && predictions === null}
        onPick={async (bucket) => setProblem(await predict(offered, bucket))}
      />
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {failed && (
        <div className="form-error" role="alert">
          <p>Your picks did not load. Check your connection.</p>
          <button type="button" className="link" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {session && predictions && predictions.length > 0 && (
        <MyPicks predictions={predictions} match={match} />
      )}
      {/* A new match starts from zero. */}
      <Board rows={leaderboard && (leaderboard.run === match.run ? leaderboard.leaderboard : [])} />
    </div>
  );
}
