// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateDisclosure } from "../src/release/record/agg.ts";

const citation =
  'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const paid = (blockTime: string) => ({
  state: "paid-direct",
  observed: { blockTime, signature: `sig-${blockTime}` },
});

describe("disclosure paid window", () => {
  it(`orders block times by instant, not by spelling (${citation})`, () => {
    // 01:00 at +02:00 is 23:00Z the day before, earlier than 00:30Z,
    // although its text sorts after it.
    const out = aggregateDisclosure({
      rows: [paid("2026-11-02T01:00:00+02:00"), paid("2026-11-02T00:30:00.000Z"), paid("not-a-time")],
    });
    expect(out.firstAt).toBe("2026-11-01T23:00:00.000Z");
    expect(out.lastAt).toBe("2026-11-02T00:30:00.000Z");
  });

  it(`names no window when no paid row has a real block time (${citation})`, () => {
    // Feb 30 must not roll over to Mar 2, and a zone-less spelling names
    // no instant at all.
    const out = aggregateDisclosure({
      rows: [
        paid(""),
        paid("2026-13-02T00:30:00Z"),
        paid("2026-02-30T00:30:00Z"),
        paid("2026-11-02T24:00:00Z"),
        paid("2026-11-02T00:30:00"),
      ],
    });
    expect(out.firstAt).toBeNull();
    expect(out.lastAt).toBeNull();
  });
});
