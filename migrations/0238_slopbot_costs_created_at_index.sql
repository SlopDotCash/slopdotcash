CREATE INDEX IF NOT EXISTS slopbot_costs_created_at
  ON slopbot_costs(created_at, provider_cost_micro_usd, cost_micro_usd);
