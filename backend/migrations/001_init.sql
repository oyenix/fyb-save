-- File: backend/migrations/001_init.sql
-- FYBSave database. Runs automatically when the API starts. Safe to run again.
--
-- Two features share the same payment and payout tables:
-- • Goals: a member saves toward their own target. The money is locked until
--   they reach the target or their unlock date, then they withdraw it to a bank.
-- • Pots: an organizer asks everyone for a fixed amount (e.g. FYB dues).
--   Members pay it in instalments; the organizer withdraws what's collected.
-- All money is stored in kobo (₦1 = 100 kobo).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

-- ── Members ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email            TEXT NOT NULL UNIQUE,
    full_name        TEXT NOT NULL,
    phone            TEXT,
    hashed_password  TEXT NOT NULL,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Personal savings goals ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS goals (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    title           TEXT NOT NULL,
    target_kobo     BIGINT NOT NULL CHECK (target_kobo > 0),
    unlock_date     DATE,                                   -- optional: withdraw from this day
    saved_kobo      BIGINT NOT NULL DEFAULT 0 CHECK (saved_kobo >= 0),      -- all confirmed deposits
    withdrawn_kobo  BIGINT NOT NULL DEFAULT 0 CHECK (withdrawn_kobo >= 0),  -- paid out or on the way
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (withdrawn_kobo <= saved_kobo)
);
CREATE INDEX IF NOT EXISTS idx_goals_user ON goals (user_id, created_at DESC);

-- ── Class pots (fixed amount per person, paid in instalments) ────────────────
CREATE TABLE IF NOT EXISTS pots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id    UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    title           TEXT NOT NULL,
    description     TEXT,
    amount_kobo     BIGINT NOT NULL CHECK (amount_kobo > 0),   -- what each member owes
    deadline        DATE,
    collected_kobo  BIGINT NOT NULL DEFAULT 0 CHECK (collected_kobo >= 0),
    withdrawn_kobo  BIGINT NOT NULL DEFAULT 0 CHECK (withdrawn_kobo >= 0),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (withdrawn_kobo <= collected_kobo)
);
CREATE INDEX IF NOT EXISTS idx_pots_organizer ON pots (organizer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pot_members (
    pot_id      UUID NOT NULL REFERENCES pots (id) ON DELETE RESTRICT,
    user_id     UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    paid_kobo   BIGINT NOT NULL DEFAULT 0 CHECK (paid_kobo >= 0),
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (pot_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_pot_members_user ON pot_members (user_id);

-- ── Money in: every deposit and instalment ───────────────────────────────────
CREATE TABLE IF NOT EXISTS payments (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tx_ref        TEXT NOT NULL UNIQUE,              -- FSD-... (goal) or FSP-... (pot)
    user_id       UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    goal_id       UUID REFERENCES goals (id) ON DELETE RESTRICT,
    pot_id        UUID REFERENCES pots (id) ON DELETE RESTRICT,
    amount_kobo   BIGINT NOT NULL CHECK (amount_kobo > 0),  -- credited to the goal / pot
    fee_kobo      BIGINT NOT NULL DEFAULT 0,                -- Bachs processing fee paid on top
    status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'successful', 'failed')),
    checkout_id   TEXT,
    charge_id     TEXT,
    paid_at       TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((goal_id IS NULL) <> (pot_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_payments_goal ON payments (goal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_pot  ON payments (pot_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id, created_at DESC);

-- ── Money out: goal withdrawals and pot withdrawals ──────────────────────────
CREATE TABLE IF NOT EXISTS payouts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference       TEXT NOT NULL UNIQUE,            -- FSW-...
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    goal_id         UUID REFERENCES goals (id) ON DELETE RESTRICT,
    pot_id          UUID REFERENCES pots (id) ON DELETE RESTRICT,
    amount_kobo     BIGINT NOT NULL CHECK (amount_kobo > 0),
    bank_code       TEXT NOT NULL,
    account_number  TEXT NOT NULL,
    account_name    TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
    payout_id       TEXT,
    failure_reason  TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((goal_id IS NULL) <> (pot_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_payouts_goal ON payouts (goal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payouts_pot  ON payouts (pot_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_payouts_updated_at ON payouts;
CREATE TRIGGER trg_payouts_updated_at BEFORE UPDATE ON payouts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
