// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { vectors } from "../kernels/vectors.ts";
import { formatDateTime } from "./format.ts";

export const aStoredTimestampShowsInUtcAndAnUnreadableOneShowsADash = vectors<string, string>(
  [
    ["2026-12-10T04:28:00.000Z", "Dec 10, 2026, 04:28 UTC"],
    ["2026-12-10T00:00:00.000Z", "Dec 10, 2026, 00:00 UTC"],
    ["2026-12-10T00:28:00.000Z", "Dec 10, 2026, 00:28 UTC"],
    ["2026-12-10T23:59:00.000Z", "Dec 10, 2026, 23:59 UTC"],
    ["", "—"],
    ["not-a-date", "—"],
    ["2026-13-40T99:99:99.000Z", "—"],
  ],
  formatDateTime,
);
