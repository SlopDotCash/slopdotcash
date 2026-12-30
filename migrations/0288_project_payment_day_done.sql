-- spec/fees/projectPayments.md, "A payment is signed only when the wallet, the list, the holds and the day all allow it"
ALTER TABLE project_payments ADD COLUMN day_done_at TEXT;
DROP INDEX project_payments_waiting;
CREATE INDEX project_payments_waiting ON project_payments (network, phase, day_done_at, looked_at);
