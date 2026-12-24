CREATE TABLE predictions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  match_id text NOT NULL REFERENCES matches (id),
  -- Not a link to match_runs: the next run can be predicted before it exists.
  run_no integer NOT NULL CHECK (run_no > 0),
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  over smallint NOT NULL CHECK (over BETWEEN 1 AND 20),
  bucket text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored', 'void')),
  points smallint CHECK (points IN (0, 3, 10)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, run_no, innings, over),
  CHECK ((status = 'scored') = (points IS NOT NULL))
);

CREATE INDEX predictions_to_settle ON predictions (match_id, run_no, innings, over)
  WHERE status = 'pending';
CREATE INDEX predictions_scored ON predictions (match_id, run_no) WHERE status = 'scored';
