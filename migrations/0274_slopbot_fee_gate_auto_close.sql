-- spec/slopbot/submissionFeeGate.md, "An ask still unpaid at its promised deadline closes the pull request"
ALTER TABLE slopbot_fee_gates ADD COLUMN auto_close_at TEXT;
UPDATE slopbot_fee_gates
SET auto_close_at = (
  SELECT CASE
    WHEN submission_fee_items.asked_at >= '2026-12-16T22:17:36.000Z'
      THEN strftime('%Y-%m-%dT%H:%M:%fZ', submission_fee_items.asked_at, '+1 hour')
    ELSE strftime('%Y-%m-%dT%H:%M:%fZ', submission_fee_items.asked_at, '+1 day')
  END
  FROM submission_fee_items
  WHERE submission_fee_items.repository_id = slopbot_fee_gates.repository_id
    AND submission_fee_items.pull_number = slopbot_fee_gates.pull_number
)
WHERE state = 'asked'
  AND reason = 'fee-needed'
  AND EXISTS (
    SELECT 1 FROM submission_fee_items
    WHERE submission_fee_items.repository_id = slopbot_fee_gates.repository_id
      AND submission_fee_items.pull_number = slopbot_fee_gates.pull_number
      AND submission_fee_items.paid_at IS NULL
      AND submission_fee_items.asked_at >= '2026-12-15T09:36:20.000Z'
      AND submission_fee_items.project_id NOT LIKE 'gate-only:%'
  );
