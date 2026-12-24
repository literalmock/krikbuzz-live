CREATE TABLE matches (
  id text PRIMARY KEY,
  home_team text NOT NULL,
  away_team text NOT NULL,
  status text NOT NULL CHECK (status IN ('upcoming', 'live', 'completed')),
  -- Sequence number of the latest ball. Never decreases.
  last_seq bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
