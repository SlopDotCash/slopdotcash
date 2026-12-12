-- spec/slopbot/valueRequests.md, "A ten-minute claim needs a due row and no other live claim on the same pull request".
CREATE INDEX slopbot_value_requests_arrival
 ON slopbot_value_requests(received_at, delivery_id);
