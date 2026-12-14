// spec/settlement/referralPublication.md, "The claims read answers only the signed-in account's cached view of the active root and says when it is stale"
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { Instant, referralInstant } from "../src/client/referrals.vibe";

describe("referralInstant", () => {
  it("refuses impossible and non-canonical instants instead of rolling or re-reading them", () => {
    expect(referralInstant("2026-02-30T00:00:00.000Z")).toBe(false);
    expect(referralInstant("2026-04-31T00:00:00Z")).toBe(false);
    expect(referralInstant("March 1, 2026")).toBe(false);
    expect(referralInstant("2026/03/01")).toBe(false);
    expect(referralInstant("2026-03-01T00:00:00+09:00")).toBe(false);
    expect(Schema.is(Instant)("2026-02-30T00:00:00.000Z")).toBe(false);
  });
  it("still reads a canonical UTC instant", () => {
    expect(referralInstant("2028-02-29T12:00:00.000Z")).toBe(true);
    expect(referralInstant("2026-11-10T00:00:00Z")).toBe(true);
    expect(Schema.is(Instant)("2026-11-10T00:00:00.000Z")).toBe(true);
  });
});
