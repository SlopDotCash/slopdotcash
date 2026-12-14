// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { validRepository } from "../src/runs/validation.ts";

describe("contributor run repository validation", () => {
  it("a repository name past the GitHub length is not a repository", () => {
    expect(validRepository(`${"a".repeat(40)}/widget`)).toBe(false);
    expect(validRepository(`acme/${"w".repeat(101)}`)).toBe(false);
    expect(validRepository(`${"a".repeat(39)}/${"w".repeat(100)}`)).toBe(true);
    expect(validRepository("acme.org/widget.js")).toBe(true);
  });
});
