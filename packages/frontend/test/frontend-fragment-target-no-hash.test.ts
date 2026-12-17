import { describe, expect, it } from "vitest";
import { targetIdOf } from "../src/platform/hashScroll.ts";
describe("fragment target no hash", () => {
  it("a fragment target without its hash still names its section", () => {
    expect(targetIdOf("section")).toBe("section");
    expect(targetIdOf("#section")).toBe("section");
    expect(targetIdOf("#a%20b")).toBe("a b");
    expect(targetIdOf("")).toBe("");
  });
});
