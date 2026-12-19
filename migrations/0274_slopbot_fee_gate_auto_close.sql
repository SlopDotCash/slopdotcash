-- spec/slopbot/submissionFeeGate.md, "An ask still unpaid an hour later closes the pull request"
ALTER TABLE slopbot_fee_gates ADD COLUMN auto_close_at TEXT;
