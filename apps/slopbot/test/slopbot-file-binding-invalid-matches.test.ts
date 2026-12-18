import { describe, expect, it } from "vitest";
import { fileBinding } from "../src/value/retained/copyRules.ts";

const file = (matches: number) => ({ matches, octoberOriginalCredit: false, acceptedSubset: false, prior: { kind: "free" } as const });

describe("fileBinding match count", () => {
  it("a count that is not a whole number of matches is ambiguous", () => {
    expect(fileBinding(file(-1)).kind).toBe("ambiguous");
    expect(fileBinding(file(0.5)).kind).toBe("ambiguous");
    expect(fileBinding(file(Number.NaN)).kind).toBe("ambiguous");
    expect(fileBinding(file(Number.POSITIVE_INFINITY)).kind).toBe("ambiguous");
    expect(fileBinding(file(1)).kind).toBe("bind");
    expect(fileBinding(file(2)).kind).toBe("ambiguous");
  });
});
