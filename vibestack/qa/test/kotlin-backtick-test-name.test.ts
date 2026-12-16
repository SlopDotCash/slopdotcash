import { describe, expect, it } from "vitest";
import { scanKotlinTestFns } from "../runners.ts";

describe("scanKotlinTestFns", () => {
  it("counts a test named in backticks", () => {
    const found = scanKotlinTestFns([
      "class FooTest {",
      "  @Test",
      "  fun `adds two numbers`() {}",
      "  @Test",
      "  fun plain() {}",
      "}",
    ]);
    expect(found.map((f) => f.name)).toEqual(["adds two numbers", "plain"]);
  });
});
