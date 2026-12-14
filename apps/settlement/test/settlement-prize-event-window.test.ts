// spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { describe, expect, it } from "vitest";
import { prizeEventWindow } from "../src/prizes/events.vibe";

const citation = `spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"`;

describe("prizeEventWindow", () => {
  it(`reads a real external prize event (${citation})`, () => {
    expect(prizeEventWindow("2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z")).toEqual({
      start: 1796083200,
      deadline: 1798761600,
    });
    expect(prizeEventWindow("2026-12-01T01:00:00+01:00", "2026-12-31T19:00:00-05:00")).toEqual({
      start: 1796083200,
      deadline: 1798761600,
    });
  });

  it(`an impossible or unreadable instant is no event (${citation})`, () => {
    expect(prizeEventWindow("2026-02-30T00:00:00Z", "2027-01-01T00:00:00Z")).toBeUndefined();
    expect(prizeEventWindow("2026-12-01T00:00:00Z", "not-a-date")).toBeUndefined();
    expect(prizeEventWindow("2027-01-01T00:00:00Z", "2026-12-01T00:00:00Z")).toBeUndefined();
  });
});
