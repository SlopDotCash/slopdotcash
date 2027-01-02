// spec/security/forwarding.md, "Each request uses its own exact row revision and a reporter-only v1 grant"
import { describe, expect, it } from "vitest";
import { githubSubmissionStatus } from "../src/screens/security/program/summary.ts";

const status = (reconcileAfter: string, nowMs: number) =>
  githubSubmissionStatus({ state: "uncertain", reconcileAfter } as unknown as Parameters<typeof githubSubmissionStatus>[0], nowMs);
const nowMs = Date.parse("2026-12-26T00:00:00.000Z");

describe("security reconcile day", () => {
  it("names the retry time for a reconcile instant on a day that exists, leap day included", () => {
    expect(status("2027-01-10T00:00:00.000Z", nowMs)).toContain("Unconfirmed \u00b7 after");
    expect(status("2024-02-29T00:00:00.000Z", Date.parse("2024-02-01T00:00:00.000Z"))).toContain("Unconfirmed \u00b7 after");
    expect(status("2026-12-10T00:00:00.000Z", nowMs)).toBe("Unconfirmed");
  });

  it("does not name a retry time on a day that does not exist", () => {
    for (const reconcileAfter of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(status(reconcileAfter, nowMs)).toBe("Unconfirmed");
    }
  });
});
