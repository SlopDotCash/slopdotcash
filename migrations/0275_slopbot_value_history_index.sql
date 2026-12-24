-- spec/slopbot/valueHistory.md, "Each page agrees with the first through sequence and total count". A pull request's history read seeks its own records instead of parsing every record of its repository.
CREATE INDEX slopbot_value_journal_pull_number ON slopbot_value_journal(repository_node_id, json_extract(record_json, '$.pullRequestNumber'), sequence);
