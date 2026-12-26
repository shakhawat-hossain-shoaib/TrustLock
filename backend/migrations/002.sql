CREATE TABLE evidence (
  id uuid PRIMARY KEY, contract text NOT NULL, agreement text NOT NULL,
  actor text NOT NULL, digest text NOT NULL, mime text NOT NULL,
  created timestamptz NOT NULL DEFAULT now(),
  UNIQUE(contract, agreement, digest)
);
CREATE TABLE evidence_access (
  id bigserial PRIMARY KEY, contract text NOT NULL, agreement text NOT NULL,
  actor text NOT NULL, action text NOT NULL, occurred timestamptz NOT NULL DEFAULT now()
);
