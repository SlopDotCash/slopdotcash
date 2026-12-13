// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
/** @throws {RangeError} */
export function isoFromMillis(millis: number): string {
  return new Date(millis).toISOString();
}

const isoInstant = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2}))?$/u;

/** @throws {never} */
export function millisFromIso(iso: string): number {
  const match = isoInstant.exec(iso);
  if (match === null) return Number.NaN;
  const [, yearText, monthText, dayText, hourText = "0", minuteText = "0", secondText = "0", zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (days === undefined || Number(dayText) < 1 || Number(dayText) > days) return Number.NaN;
  if (Number(hourText) > 23 || Number(minuteText) > 59 || Number(secondText) > 59) return Number.NaN;
  if (zone !== undefined && zone !== "Z" && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59)) return Number.NaN;
  return Date.parse(iso);
}
