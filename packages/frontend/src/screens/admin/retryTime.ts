// spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable"

function dayExists(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/u.exec(value);
  if (match === null || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return daysInMonth !== undefined && day >= 1 && day <= daysInMonth;
}

/** @throws {never} */
export function untilRetry(retryAt: string, now: number): string {
  if (!dayExists(retryAt)) return "unknown";
  const minutes = Math.round((Date.parse(retryAt) - now) / 60_000);
  if (minutes <= 0) return "due";
  if (minutes < 60) return `in ${minutes}m`;
  if (minutes < 1440) return `in ${Math.round(minutes / 60)}h`;
  return `in ${Math.round(minutes / 1440)}d`;
}
