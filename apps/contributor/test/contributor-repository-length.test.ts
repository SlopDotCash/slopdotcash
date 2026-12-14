// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { validRepository } from "../src/runs/validation.ts";

describe("repository validation", () => {
  it("accepts no repository naming an overlong part", () => {
    expect(validRepository("SlopDotCash/slopdotcash")).toBe(true);
    expect(validRepository(`${"a".repeat(100)}/${"b".repeat(100)}`)).toBe(true);
    expect(validRepository(`${"a".repeat(101)}/repo`)).toBe(false);
    expect(validRepository(`owner/${"b".repeat(101)}`)).toBe(false);
    expect(validRepository("org/..")).toBe(false);
  });
});
