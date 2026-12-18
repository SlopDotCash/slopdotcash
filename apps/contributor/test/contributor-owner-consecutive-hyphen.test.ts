// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { validRepository } from "../src/runs/validation.ts";

describe("validRepository owner hyphens", () => {
  it("refuses an owner with consecutive hyphens, which no GitHub account can have", () => {
    expect(validRepository("a--b/repo")).toBe(false);
    expect(validRepository("acme-org/widget.js")).toBe(true);
    expect(validRepository("SlopDotCash/slopdotcash")).toBe(true);
  });
});
