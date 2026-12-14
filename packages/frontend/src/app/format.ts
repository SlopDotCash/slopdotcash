// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import type { NoticeAge } from "../../gen/frontend__presentation.ts";

const utcMinute = new Intl.DateTimeFormat("en-US", { day: "numeric", hour: "2-digit", hour12: false, minute: "2-digit", month: "short", timeZone: "UTC", year: "numeric" });
const localDay = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" });
const localDayOfYear = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric" });

/** @throws {never} */
export function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : `${utcMinute.format(date)} UTC`;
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
      const date = new Date(at);
      if (Number.isNaN(date.getTime()) || !Number.isFinite(nowMs)) return { short: "—", long: "—" };
      const day = (date.getFullYear() === new Date(nowMs).getFullYear() ? localDay : localDayOfYear).format(date);
      return { short: day, long: `on ${day}` };
    }
    default: {
      const _exhaustive: never = age.unit;
      return _exhaustive;
    }
  }
}
