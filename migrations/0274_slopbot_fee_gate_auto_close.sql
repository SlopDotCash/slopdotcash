-- spec/slopbot/submissionFeeGate.md, "An ask still unpaid an hour later closes the pull request"
-- The close deadline lives apart from the scheduling timer (next_check_at),
-- so claiming or deferring a check never gives an ask a deadline it did not
-- have. Rows recorded before this column carry no deadline and never close.
ALTER TABLE slopbot_fee_gates ADD COLUMN auto_close_at TEXT;
