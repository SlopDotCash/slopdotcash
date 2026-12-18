ALTER TABLE slopbot_marketplace_accounts
  ADD COLUMN pending_effective_at INTEGER NOT NULL DEFAULT 0 CHECK (pending_effective_at >= 0);

UPDATE slopbot_marketplace_accounts
  SET pending_effective_at = effective_at
  WHERE pending_plan_tier <> 'none';
