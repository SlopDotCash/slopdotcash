import { describe, expect, it } from "vitest";
import { buildSwiftTestFilter } from "../runners.ts";

describe("buildSwiftTestFilter", () => {
  it("escapes regex characters in test names", () => {
    const filter = buildSwiftTestFilter(["Suite.testFoo(bar)", "Suite.testBaz+qux"]);
    expect(filter).toBeDefined();
    const re = new RegExp(filter!);
    expect(re.test("Suite.testFoo(bar)")).toBe(true);
    expect(re.test("Suite/testBaz+qux")).toBe(true);
    expect(re.test("Suite.testFooXbarY")).toBe(false);
    expect(re.test("Suite.testBazzzqux")).toBe(false);
  });
});
