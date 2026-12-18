import { describe, expect, it } from "vitest";
import { legacyHolder } from "../src/projects/store/legacy.ts";

describe("legacyHolder padded key", () => {
  it("names the holder for a key padded with whitespace", () => {
    expect(legacyHolder("  SlopDotCash/slopdotcash  ")).toBe("slopdotcash");
    expect(legacyHolder("SlopDotCash/slopdotcash")).toBe("slopdotcash");
    expect(legacyHolder("  nobody/nothing  ")).toBeUndefined();
  });
});
