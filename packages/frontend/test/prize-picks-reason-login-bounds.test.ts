// spec/settlement/prizePots.md, "A picks batch is refused with one fixed code"
import { describe, expect, it } from "vitest";
import { pickProblem } from "../src/screens/prizes/pickBounds.ts";

describe("prize picks reason and login bounds", () => {
  it("refuses a pick the batch rule would refuse, before it is sent (spec/settlement/prizePots.md, \"A picks batch is refused with one fixed code\")", () => {
    expect(pickProblem("octo", "Great work")).toBeDefined();
    expect(pickProblem("octo", "x".repeat(19))).toBeDefined();
    expect(pickProblem("octo", "x".repeat(501))).toBeDefined();
    expect(pickProblem("octo", "first line\nsecond line padding")).toBeDefined();
    expect(pickProblem("", "x".repeat(20))).toBeDefined();
    expect(pickProblem("a".repeat(40), "x".repeat(20))).toBeDefined();
    expect(pickProblem("-octo", "x".repeat(20))).toBeDefined();
  });

  it("accepts a pick at both reason bounds with a valid login", () => {
    expect(pickProblem("octo-cat", "x".repeat(20))).toBeUndefined();
    expect(pickProblem("a".repeat(39), "x".repeat(500))).toBeUndefined();
  });
});
