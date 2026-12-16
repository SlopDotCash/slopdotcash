import { describe, expect, it } from "vitest";
import { nextNoteId } from "../src/prototypes.ts";

describe("nextNoteId", () => {
  it("does not collapse a huge stored id to nInfinity", () => {
    const huge = "9".repeat(400);
    expect(nextNoteId([{ id: `n${huge}` } as never])).toBe(`n1${"0".repeat(400)}`);
    expect(nextNoteId([{ id: "n2" } as never])).toBe("n3");
  });
});
