CREATE TABLE IF NOT EXISTS challenges (
  id text PRIMARY KEY, address text NOT NULL, message text NOT NULL,
  expires timestamptz NOT NULL DEFAULT now() + interval '5 minutes'
);
CREATE TABLE IF NOT EXISTS sessions (
  digest text PRIMARY KEY, address text NOT NULL,
  expires timestamptz NOT NULL DEFAULT now() + interval '1 hour'
);
CREATE TABLE IF NOT EXISTS events (
  contract text NOT NULL, tx text NOT NULL, position integer NOT NULL,
  block integer NOT NULL, agreement text NOT NULL, kind text NOT NULL, payload jsonb NOT NULL,
  PRIMARY KEY(contract, tx, position)
);
CREATE INDEX IF NOT EXISTS event_history ON events(contract, agreement, block);
CREATE TABLE IF NOT EXISTS cursors (
  contract text PRIMARY KEY, height integer NOT NULL, hash text NOT NULL
);
