import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("an avatar initial for a name written with padding", () => {
  it("is the first letter of the name, not its padding", () => {
    expect(initialOf("  octocat")).toBe("o");
    expect(initialOf("\t\nAda")).toBe("A");
    expect(initialOf(" \u{1f680} Rocket")).toBe("\u{1f680}");
  });

  it("keeps unpadded names and blank names as they were", () => {
    expect(initialOf("octocat")).toBe("o");
    expect(initialOf("E\u0301lan")).toBe("E\u0301");
    expect(initialOf("   ")).toBe("");
    expect(initialOf("")).toBe("");
  });
});
