import { describe, expect, it } from "vitest";
import { extractConjunctSpans, findDefBodySpan } from "../../mutate.ts";

const qnt = [
  "module m {",
  "  var count: int",
  "  pure def canAdd(n: int): bool = n > 0 and count + n <= 10",
  "  action add(n: int): bool = all { count' = count + n, count >= 0 }",
  "  pure def alwaysOk: bool = count >= 0 and count <= 10",
  "}",
].join("\n");

describe("mutate definition body span", () => {
  it("ends a guard body at the following action, not after it", () => {
    const span = findDefBodySpan(qnt, "canAdd");
    expect(span).toBeDefined();
    expect(extractConjunctSpans(qnt, span!).map((part) => part.text)).toEqual(["n > 0", "count + n <= 10"]);
  });

  it("still ends an invariant body at the module close", () => {
    const span = findDefBodySpan(qnt, "alwaysOk");
    expect(span).toBeDefined();
    expect(extractConjunctSpans(qnt, span!).map((part) => part.text)).toEqual(["count >= 0", "count <= 10"]);
  });
});
