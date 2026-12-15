import { describe, expect, it } from "vitest";
import { prove } from "../../machine.ts";

describe("prove", () => {
  it("the copy a second proof makes is still the RegExp or Error it copies", () => {
    const pattern = /ab+c/gi as RegExp & { label?: string };
    pattern.lastIndex = 2;
    pattern.label = "x";
    prove("spec", pattern, { type: "first" });
    const patternCopy = prove("spec", pattern, { type: "second" });
    expect(patternCopy).not.toBe(pattern);
    expect(patternCopy.source).toBe("ab+c");
    expect(patternCopy.flags).toBe("gi");
    expect(patternCopy.lastIndex).toBe(2);
    expect(patternCopy.label).toBe("x");

    const failure = new Error("boom", { cause: "why" }) as Error & { code?: string };
    failure.code = "E1";
    prove("spec", failure, { type: "first" });
    const failureCopy = prove("spec", failure, { type: "second" });
    expect(failureCopy).not.toBe(failure);
    expect(failureCopy).toBeInstanceOf(Error);
    expect(failureCopy.message).toBe("boom");
    expect(failureCopy.cause).toBe("why");
    expect(failureCopy.code).toBe("E1");
  });
});
