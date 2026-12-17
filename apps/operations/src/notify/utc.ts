// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"; spec/slopbot/spendAlerts.md, "One claim per run, in order, and an ambiguous send is never resent"
/** @throws {RangeError} */
export function utcText(millis: number): string {
  const date = new Date(millis);
  if (!Number.isFinite(date.getTime())) throw new RangeError(`${millis} is not a readable utc instant`);
  return date.toUTCString();
}
