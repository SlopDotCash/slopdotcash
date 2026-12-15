// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
/** @throws {RangeError} */
export function isoFromMillis(millis: number): string {
  return new Date(millis).toISOString();
}

const ISO_INSTANT = /^([+-]\d{6}|\d{4})-(\d{2})-(\d{2})(?:[Tt](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?([Zz]|[+-]\d{2}:?\d{2}))?$/;

/**
 * The instant an ISO 8601 date or date-time names. A date-time must carry its offset:
 * without one `Date.parse` reads it in the local zone, and it reads date-like text that
 * is not ISO at all (`01/02/2026`), rolls an impossible date into the next month
 * (`2026-02-30`), and answers `NaN` for the rest, which every expiry comparison then
 * reads as not expired. None of those is an instant this can return.
 *
 * @throws {RangeError} where `iso` names no such instant.
 */
export function millisFromIso(iso: string): number {
  const parts = ISO_INSTANT.exec(iso);
  if (parts === null) throw new RangeError("not an ISO instant");
  const [year, month, day, hour, minute, second] = parts.slice(1, 7).map((part) => (part === undefined ? 0 : Number(part)));
  const offset = parts[7];
  const offsetHour = offset === undefined || offset.toUpperCase() === "Z" ? 0 : Number(offset.slice(1, 3));
  const offsetMinute = offset === undefined || offset.toUpperCase() === "Z" ? 0 : Number(offset.slice(-2));
  const date = new Date(0);
  date.setUTCFullYear(year!, month! - 1, day);
  const realDate = date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
  if (!realDate || hour! > 23 || minute! > 59 || second! > 59 || offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute > 0)) {
    throw new RangeError("not an ISO instant");
  }
  const millis = Date.parse(iso);
  if (!Number.isFinite(millis)) throw new RangeError("not an ISO instant");
  return millis;
}
