// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { vectors } from "../kernels/vectors.ts";
import type { NoticeAge } from "../../gen/frontend__presentation.ts";
import { formatDateTime, formatNoticeAge } from "./format.ts";

export const aStoredTimestampShowsInUtcAndAnUnreadableOneShowsADash = vectors<string, string>(
  [
    ["2026-12-10T04:28:00.000Z", "Dec 10, 2026, 04:28 UTC"],
    ["", "—"],
    ["not-a-date", "—"],
    ["2026-13-40T99:99:99.000Z", "—"],
  ],
  formatDateTime,
);

export const anUnreadableNoticeDateShowsADashNotACrash = vectors<readonly [NoticeAge, string, number], { readonly short: string; readonly long: string }>(
  [
    [[{ unit: "AgeDate", count: 0 }, "not-a-date", 0], { short: "—", long: "at an unknown date" }],
    [[{ unit: "AgeDate", count: 0 }, "", 0], { short: "—", long: "at an unknown date" }],
    [[{ unit: "AgeMinutes", count: 1 }, "not-a-date", 0], { short: "1m", long: "1 minute ago" }],
  ],
  ([age, at, nowMs]) => formatNoticeAge(age, at, nowMs),
);
