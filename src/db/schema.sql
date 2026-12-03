-- Applied automatically at startup; safe to run repeatedly.
CREATE TABLE IF NOT EXISTS emails (
  id          BIGSERIAL PRIMARY KEY,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  recipients  TEXT[] NOT NULL,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  message_id  TEXT,
  accepted    TEXT[],
  rejected    TEXT[],
  error       TEXT
);

CREATE INDEX IF NOT EXISTS emails_created_at_idx ON emails (created_at DESC);

-- CC addresses used for each email (added after the first version, so it is added to existing tables too).
ALTER TABLE emails ADD COLUMN IF NOT EXISTS cc TEXT[];

-- Saved recipients. They receive emails only after confirming through the verification link.
CREATE TABLE IF NOT EXISTS recipients (
  id                    BIGSERIAL PRIMARY KEY,
  email                 TEXT NOT NULL,
  name                  TEXT NOT NULL DEFAULT '',
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified')),
  token_hash            TEXT,          -- SHA-256 of the verification token (the token itself is never stored)
  token_expires_at      TIMESTAMPTZ,
  verification_sent_at  TIMESTAMPTZ,
  verified_at           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS recipients_email_key ON recipients (lower(email));
CREATE INDEX IF NOT EXISTS recipients_token_hash_idx ON recipients (token_hash);
-- Active recipients (once verified) receive every email sent from the send page. Toggled in Settings.
ALTER TABLE recipients ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- App settings managed from the dashboard's Settings page, one row per setting.
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
