CREATE TABLE security_routing_cursor (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  next_start INTEGER NOT NULL CHECK(next_start >= 0)
) STRICT;
