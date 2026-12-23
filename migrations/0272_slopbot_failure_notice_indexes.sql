-- spec/slopbot/spendAlerts.md, "A failed call notice is sent only after its route settled, and a served or repeated failure is suppressed".
CREATE INDEX slopbot_provider_failure_receipts_recorded ON slopbot_provider_failure_receipts(recorded_at);
CREATE INDEX slopbot_provider_failure_notices_unclaimed ON slopbot_provider_failure_notices(call_id) WHERE claimed_at IS NULL;
