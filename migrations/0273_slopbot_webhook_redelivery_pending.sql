-- spec/slopbot/webhookDelivery.md, "A failed delivery is redelivered at most three times, never once accepted, and at most 100 a run"
CREATE TABLE slopbot_webhook_redelivery_pending (
 guid TEXT PRIMARY KEY CHECK (length(guid) BETWEEN 1 AND 100),
 delivery_id TEXT NOT NULL CHECK (length(delivery_id) BETWEEN 1 AND 20 AND delivery_id NOT GLOB '*[^0-9]*'),
 delivered_order INTEGER NOT NULL CHECK (delivered_order > 0),
 status_code INTEGER NOT NULL CHECK (status_code = 0 OR status_code >= 500),
 updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX slopbot_webhook_redelivery_pending_order ON slopbot_webhook_redelivery_pending(delivered_order DESC);
