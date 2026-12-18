// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { vectors } from "../kernels/vectors.ts";
import { formatDateTime } from "./format.ts";

export const aStoredTimestampShowsInUtcAndAnUnreadableOneShowsADash = vectors<string, string>(
  [
    ["2026-12-10T04:28:00.000Z", "Dec 10, 2026, 04:28 UTC"],
    ["", "—"],
    ["not-a-date", "—"],
    ["2026-13-40T99:99:99.000Z", "—"],
    ["2026-02-30T04:28:00.000Z", "—"],
    ["2026-04-31T04:28:00.000Z", "—"],
    ["12/10/2026", "—"],
    ["2026-12-10T04:28:00", "—"],
    ["2026-12-10T04:28:00+14:00", "Dec 9, 2026, 14:28 UTC"],
    ["2026-12-10T04:28:00-12:00", "Dec 10, 2026, 16:28 UTC"],
    ["2026-12-10T04:28:00+14:01", "—"],
    ["2026-12-10T04:28:00+23:59", "—"],
  ],
  formatDateTime,
);
