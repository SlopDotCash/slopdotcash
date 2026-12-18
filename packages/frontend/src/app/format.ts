// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import type { NoticeAge } from "../../gen/frontend__presentation.ts";

const utcMinute = new Intl.DateTimeFormat("en-US", { day: "numeric", hour: "2-digit", hour12: false, minute: "2-digit", month: "short", timeZone: "UTC", year: "numeric" });
const localDay = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" });
const localDayOfYear = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric" });

const isoInstant = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/u;

/** @throws {never} */
function storedInstant(value: string): Date | undefined {
  const match = isoInstant.exec(value);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || day < 1 || day > daysInMonth) return undefined;
  if (match[4] !== undefined && (Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6] ?? 0) > 59)) return undefined;
  const offset = match[7];
  if (offset !== undefined && offset !== "Z") {
    const offsetMinutes = Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6));
    if (offsetMinutes > (offset.startsWith("-") ? 12 * 60 : 14 * 60)) return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** @throws {never} */
export function formatDateTime(value: string): string {
  const date = storedInstant(value);
  return date === undefined ? "—" : `${utcMinute.format(date)} UTC`;
}

export function formatNoticeAge(age: NoticeAge, at: string, nowMs: number): { readonly short: string; readonly long: string } {
  switch (age.unit) {
    case "AgeNow":
      return { short: "now", long: "just now" };
    case "AgeMinutes":
      return { short: `${age.count}m`, long: `${age.count} ${age.count === 1 ? "minute" : "minutes"} ago` };
    case "AgeHours":
      return { short: `${age.count}h`, long: `${age.count} ${age.count === 1 ? "hour" : "hours"} ago` };
    case "AgeDate": {
      const date = storedInstant(at);
      if (date === undefined) return { short: "—", long: "—" };
      const day = (date.getFullYear() === new Date(nowMs).getFullYear() ? localDay : localDayOfYear).format(date);
      return { short: day, long: `on ${day}` };
    }
    default: {
      const _exhaustive: never = age.unit;
      return _exhaustive;
    }
  }
}
