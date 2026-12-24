-- One line for each ball. Kept apart from balls, because a line can be replaced and a ball cannot.
CREATE TABLE commentary (
  match_id text NOT NULL,
  seq bigint NOT NULL,
  body text NOT NULL,
  source text NOT NULL DEFAULT 'template' CHECK (source IN ('ai', 'template')),
  -- AI lines refused because they did not match the ball.
  refused smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, seq),
  FOREIGN KEY (match_id, seq) REFERENCES balls (match_id, seq)
);

CREATE INDEX commentary_to_write ON commentary (seq) WHERE source = 'template';
