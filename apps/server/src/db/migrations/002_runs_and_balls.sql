-- One playing of a match. The demo starts a new run each time a match ends.
CREATE TABLE match_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches (id),
  run_no integer NOT NULL CHECK (run_no > 0),
  -- The scoreboard after the latest ball: always what replaying the run's balls gives.
  state jsonb NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (match_id, run_no)
);

ALTER TABLE matches ADD COLUMN current_run_id bigint REFERENCES match_runs (id);

CREATE TABLE balls (
  match_id text NOT NULL REFERENCES matches (id),
  seq bigint NOT NULL CHECK (seq > 0),
  run_id bigint NOT NULL REFERENCES match_runs (id),
  innings smallint NOT NULL,
  over smallint NOT NULL,
  -- The full ball message, exactly as fans receive it.
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);

CREATE INDEX balls_by_over ON balls (run_id, innings, over);
