-- Devices that want an alert when a wicket falls. They belong to a browser, not to an account.
CREATE TABLE push_subscriptions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches (id),
  -- The address at the browser's push service. Whoever has it can only send with our private key.
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, endpoint)
);
