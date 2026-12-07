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

-- Old app settings (the global CC list was kept here; it moves to the "General" form below).
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Forms filled in by public visitors. Each form has its own fields, recipients and CC list.
CREATE TABLE IF NOT EXISTS forms (
  id               BIGSERIAL PRIMARY KEY,
  slug             TEXT NOT NULL UNIQUE,             -- public address: /f/<slug>
  name             TEXT NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  fields           JSONB NOT NULL DEFAULT '[]',      -- [{ key, label, type, required, placeholder, options }]
  cc               TEXT[] NOT NULL DEFAULT '{}',
  email_subject    TEXT NOT NULL DEFAULT '',         -- empty → "New submission: <name>"; {{fieldKey}} is replaced
  success_message  TEXT NOT NULL DEFAULT 'Thank you! Your response has been sent.',
  accepting        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE recipients ADD COLUMN IF NOT EXISTS form_id BIGINT REFERENCES forms(id) ON DELETE CASCADE;
ALTER TABLE emails     ADD COLUMN IF NOT EXISTS form_id BIGINT REFERENCES forms(id) ON DELETE SET NULL;
ALTER TABLE emails     ADD COLUMN IF NOT EXISTS data JSONB;   -- submitted field values
CREATE INDEX IF NOT EXISTS emails_form_id_idx ON emails (form_id, created_at DESC);

-- One-time move from the single global setup: recipients, the CC list and past emails go to a "General" form.
DO $$
DECLARE
  fid BIGINT;
BEGIN
  IF EXISTS (SELECT 1 FROM recipients WHERE form_id IS NULL) OR EXISTS (SELECT 1 FROM settings WHERE key = 'cc') THEN
    INSERT INTO forms (slug, name, fields, cc)
    VALUES (
      'general', 'General',
      '[{"key":"name","label":"Name","type":"text","required":true,"placeholder":"","options":[]},
        {"key":"email","label":"Email","type":"email","required":true,"placeholder":"","options":[]},
        {"key":"message","label":"Message","type":"textarea","required":true,"placeholder":"","options":[]}]',
      coalesce((SELECT array(SELECT jsonb_array_elements_text(value)) FROM settings WHERE key = 'cc'), '{}')
    )
    ON CONFLICT (slug) DO UPDATE SET updated_at = now()
    RETURNING id INTO fid;
    UPDATE recipients SET form_id = fid WHERE form_id IS NULL;
    UPDATE emails SET form_id = fid WHERE form_id IS NULL;
    DELETE FROM settings WHERE key = 'cc';
  END IF;
END $$;

ALTER TABLE recipients ALTER COLUMN form_id SET NOT NULL;
-- The same address may be on several forms; it is verified separately for each.
DROP INDEX IF EXISTS recipients_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS recipients_form_email_key ON recipients (form_id, lower(email));
