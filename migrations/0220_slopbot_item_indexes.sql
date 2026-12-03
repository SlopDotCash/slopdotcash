-- spec/slopbot/publicFeeds.md, "The per-repository summary counts reviewed, blocked, labeled, closed, reopened and appealed items from D1 only".
-- The summary reads each item's reviews and actions by repository and item.
CREATE INDEX slopbot_reviews_item ON slopbot_reviews(repository_id, item_node_id, status);
CREATE INDEX slopbot_actions_item ON slopbot_actions(repository_id, item_node_id, action, created_at);
