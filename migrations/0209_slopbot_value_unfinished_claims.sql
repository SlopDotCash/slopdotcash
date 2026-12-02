-- spec/slopbot/valueRequests.md, "A request claimed three times without an outcome ends as exhausted attempts".
ALTER TABLE slopbot_value_processing ADD COLUMN unfinished_claims INTEGER NOT NULL DEFAULT 0
 CHECK(unfinished_claims >= 0 AND unfinished_claims <= 3);
UPDATE slopbot_value_processing SET unfinished_claims = 3
WHERE state = 'running' AND lease_until <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
