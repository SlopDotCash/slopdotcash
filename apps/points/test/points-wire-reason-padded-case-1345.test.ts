import { describe, expect, it } from "vitest";
import { wireOf } from "../src/census/wire.ts";

describe("census reason spelling reading", () => {
  it("reads a padded or capitalised reason as that reason", () => {
    expect(wireOf("Blocked")).toBe(5);
    expect(wireOf(" blocked " as never)).toBe(5);
    expect(wireOf("CHANGESREQUESTED" as never)).toBe(9);
    expect(wireOf(" DraftItem " as never)).toBe(6);
    expect(wireOf("Closed")).toBe(-1);
    expect(wireOf("something-else" as never)).toBe(-1);
  });
});
