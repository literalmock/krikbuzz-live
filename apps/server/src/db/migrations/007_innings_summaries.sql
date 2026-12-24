CREATE TABLE innings_summaries (
  run_id bigint NOT NULL REFERENCES match_runs (id),
  innings smallint NOT NULL CHECK (innings IN (1, 2)),
  summary text NOT NULL,
  highlights jsonb NOT NULL CHECK (jsonb_array_length(highlights) = 3),
  source text NOT NULL DEFAULT 'template' CHECK (source IN ('ai', 'template')),
  -- AI summaries refused because they did not match the innings.
  refused smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (run_id, innings)
);

CREATE INDEX innings_summaries_to_write ON innings_summaries (run_id) WHERE source = 'template';
