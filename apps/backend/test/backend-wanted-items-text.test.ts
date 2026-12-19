// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"; spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row"
import { describe, expect, it } from "vitest";
import { characterCount, wantedReferences } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});

describe("wanted item references", () => {
  it('reads only an exact wanted anchor, not a longer fragment that starts with one (spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row")', () => {
    expect(wantedReferences("Slop-Wanted: https://slop.cash/projects/charter#wanted-12")).toEqual([{ projectId: "charter", number: 12 }]);
    expect(wantedReferences("see (/projects/charter#wanted-12).")).toEqual([{ projectId: "charter", number: 12 }]);
    expect(wantedReferences("https://slop.cash/projects/charter#wanted-12abc")).toEqual([]);
    expect(wantedReferences("https://slop.cash/projects/charter#wanted-12-foo")).toEqual([]);
    expect(wantedReferences("https://slop.cash/projects/charter#wanted-12_foo")).toEqual([]);
    expect(wantedReferences("https://slop.cash/projects/charter#wanted-12345678")).toEqual([]);
  });
});
