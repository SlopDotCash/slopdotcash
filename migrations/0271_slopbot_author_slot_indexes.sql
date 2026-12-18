-- spec/slopbot/routing.md, "Live claims, recent completions and unresolved closes occupy the author's three slots".
CREATE INDEX slopbot_close_attempts_review ON slopbot_close_attempts(review_key, created_at);
CREATE INDEX slopbot_reviews_author_completed ON slopbot_reviews(repository_id, author_id, completed_at);
CREATE INDEX slopbot_reviews_author_running ON slopbot_reviews(repository_id, author_id) WHERE status = 'running';
