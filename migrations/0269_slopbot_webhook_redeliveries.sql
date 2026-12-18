-- spec/slopbot/webhookDelivery.md, "A failed delivery is redelivered at most three times, never once accepted, and at most 100 a run"
CREATE TABLE slopbot_webhook_redelivery_scan (
 id TEXT PRIMARY KEY CHECK (id = 'github'),
 examined INTEGER NOT NULL CHECK (examined >= 0),
 walk_top INTEGER CHECK (walk_top IS NULL OR walk_top > 0),
 walk_cursor TEXT CHECK (walk_cursor IS NULL OR (walk_cursor GLOB '/app/hook/deliveries?*' AND length(walk_cursor) <= 2000)),
 updated_at TEXT NOT NULL,
 CHECK ((walk_top IS NULL) = (walk_cursor IS NULL))
) STRICT;

CREATE TABLE slopbot_webhook_redeliveries (
 guid TEXT PRIMARY KEY CHECK (length(guid) BETWEEN 1 AND 100),
 attempts INTEGER NOT NULL CHECK (attempts BETWEEN 0 AND 3),
 last_redelivered INTEGER NOT NULL CHECK (last_redelivered >= 0),
 accepted INTEGER NOT NULL CHECK (accepted IN (0, 1)),
 updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX slopbot_webhook_redeliveries_updated ON slopbot_webhook_redeliveries(updated_at);
