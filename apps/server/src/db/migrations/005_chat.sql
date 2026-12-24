CREATE TABLE chat_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches (id),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  -- The latest ball when the message was sent.
  ball_seq bigint,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'removed')),
  -- 'local' means that only the word filter has seen it, so the AI checks it again later.
  moderated_by text NOT NULL CHECK (moderated_by IN ('ai', 'local')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (match_id, ball_seq) REFERENCES balls (match_id, seq)
);

CREATE INDEX chat_messages_visible ON chat_messages (match_id, id) WHERE status = 'visible';
CREATE INDEX chat_messages_to_recheck ON chat_messages (id)
  WHERE moderated_by = 'local' AND status = 'visible';
