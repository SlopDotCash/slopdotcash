-- spec/slopbot/valueRequests.md, "Merged pull requests are the first never-started requests of a run".
CREATE TABLE slopbot_value_merged_pulls (
 repository_id INTEGER NOT NULL,
 pull_request_number INTEGER NOT NULL,
 delivery_id TEXT NOT NULL REFERENCES slopbot_value_requests(delivery_id),
 received_at TEXT NOT NULL,
 PRIMARY KEY(repository_id, pull_request_number)
) STRICT;
CREATE INDEX slopbot_value_merged_pulls_arrival
 ON slopbot_value_merged_pulls(received_at, delivery_id);
CREATE TRIGGER slopbot_value_merged_pulls_started AFTER INSERT ON slopbot_value_processing
BEGIN
 DELETE FROM slopbot_value_merged_pulls
  WHERE repository_id = (SELECT repository_id FROM slopbot_value_requests WHERE delivery_id = NEW.delivery_id)
   AND pull_request_number = (SELECT pull_request_number FROM slopbot_value_requests WHERE delivery_id = NEW.delivery_id);
END;
