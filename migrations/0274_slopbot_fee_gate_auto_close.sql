-- spec/slopbot/submissionFeeGate.md, "An ask still unpaid an hour later closes the pull request"
ALTER TABLE slopbot_fee_gates ADD COLUMN auto_close_at TEXT;
UPDATE slopbot_fee_gates
SET auto_close_at = next_check_at
WHERE state = 'asked'
  AND next_check_at IS NOT NULL
  AND reason = 'fee-needed'
  AND EXISTS (
    SELECT 1 FROM submission_fee_items
    WHERE submission_fee_items.repository_id = slopbot_fee_gates.repository_id
      AND submission_fee_items.pull_number = slopbot_fee_gates.pull_number
      AND submission_fee_items.paid_at IS NULL
      AND submission_fee_items.asked_at >= '2026-12-16T22:17:36.000Z'
      AND submission_fee_items.project_id NOT LIKE 'gate-only:%'
  );
