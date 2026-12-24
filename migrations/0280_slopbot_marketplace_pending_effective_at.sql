ALTER TABLE slopbot_marketplace_accounts
  ADD COLUMN pending_effective_at INTEGER NOT NULL DEFAULT 0 CHECK (pending_effective_at >= 0);

UPDATE slopbot_marketplace_accounts
  SET pending_effective_at = effective_at
  WHERE pending_plan_tier <> 'none';

UPDATE slopbot_marketplace_accounts
  SET effective_at = COALESCE((
    SELECT MAX(d.effective_at)
    FROM slopbot_marketplace_deliveries AS d
    WHERE d.account_id = slopbot_marketplace_accounts.account_id
      AND d.action IN ('purchased', 'changed')
      AND d.effective_at <= slopbot_marketplace_accounts.pending_effective_at
  ), effective_at)
  WHERE pending_plan_tier <> 'none';
