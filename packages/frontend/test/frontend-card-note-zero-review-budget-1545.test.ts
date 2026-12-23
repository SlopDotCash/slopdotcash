// spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { cardNote, type ListedProject } from "../src/screens/home/listing.ts";
const noteOf = (fundingState: string, committedMinor: bigint) =>
  cardNote({ reward: { reviewBudget: { fundingState, committedMinor, monthlyCapDisplay: "$0" } } } as unknown as ListedProject);
describe("card review budget line", () => {
  it("adds no line for a committed budget of zero", () => {
    expect(noteOf("committed", 0n)).toBeUndefined();
    expect(noteOf("committed", -100n)).toBeUndefined();
  });
  it("still shows a funded review budget as before", () => {
    expect(noteOf("committed", 100_000_000n)).toBe("+$100 reviews");
    expect(noteOf("pledged", 100_000_000n)).toBeUndefined();
    expect(cardNote({ reward: {} } as unknown as ListedProject)).toBeUndefined();
  });
});
