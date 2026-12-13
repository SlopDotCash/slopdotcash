// spec/settlement/monthly.md, "Story: Propose one month once from accepted work"
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { describe, expect, it } from "vitest";
import { normalizeWebsiteInput } from "../src/kernels/projectLinks.ts";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { contributionWindowText, stagesOf } from "../src/screens/cycles/stages.ts";

const cases = [
  ["2026-11", "2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", "Nov 1, 2026–Nov 30, 2026"],
  ["2026-12", "2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "Dec 1, 2026–Dec 31, 2026"],
  ["2028-02", "2028-02-01T00:00:00.000Z", "2028-03-01T00:00:00.000Z", "Feb 1, 2028–Feb 29, 2028"],
  ["2026-11", "2026-11-15T00:00:00.000Z", "2026-12-01T00:00:00.000Z", "Nov 15, 2026–Nov 30, 2026"],
  ["2027-01", "2027-01-01T00:00:00.000Z", "2027-01-15T12:00:00.000Z", "Jan 1, 2027–Jan 15, 2027"],
] as const;

describe("cycle contribution window display", () => {
  it.each(cases)("shows the last included day for %s", (cycleId, from, to, expected) => {
    const period = parsePeriod(cycleId);
    if (period === undefined) throw new Error(cycleId);
    const record = { ...paidCycle, cycleId, contributionWindow: { from, to } };
    const { stages } = stagesOf({ record, view: undefined, period, capMinor: 0n, from, to, nowMs: Date.parse("2026-12-08T00:00:00.000Z") });
    expect(contributionWindowText(from, to)).toBe(expected);
    expect(stages[0]?.description).toBe(expected);
  });
});

describe("project website IPv6 host (spec/frontend/projectLinks.md, \"The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present\")", () => {
  it("accepts a public IPv6 literal website", () => {
    expect(normalizeWebsiteInput("https://[2606:4700:4700::1111]/")).toEqual({ ok: true, value: "https://[2606:4700:4700::1111]/" });
    expect(normalizeWebsiteInput("https://[2001:4860:4860::8888]/")).toEqual({ ok: true, value: "https://[2001:4860:4860::8888]/" });
    expect(normalizeWebsiteInput("https://example.com/")).toEqual({ ok: true, value: "https://example.com/" });
  });

  it("still refuses non-public IPv6 and IPv4 hosts", () => {
    for (const value of ["https://[::1]/", "https://[fe80::1]/", "https://[fd00::1]/", "https://[ff02::1]/", "https://[::ffff:127.0.0.1]/", "https://127.0.0.1/", "https://[fec0::1]/", "https://[100::1]/", "https://[64:ff9b::7f00:1]/", "https://[64:ff9b:1::1]/", "https://[2001::1]/", "https://[2001:db8::1]/", "https://[3fff::1]/"]) {
      expect(normalizeWebsiteInput(value).ok).toBe(false);
    }
  });
});
