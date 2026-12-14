// vibestack/studio/spec/index.md, "Story: Sync with an agent"
import { describe, expect, it } from "vitest";
import { promptFor, type Manifest } from "../src/doc.ts";

const manifest: Manifest = {
  published: "2026-12-14T00:00:00Z",
  changes: [{ action: "changed", kind: "rule", spec: "spec/index.md", key: "A rule", what: ["prose"], todo: [] }],
  regenerate: [],
  code: [],
  citations: [],
};

describe("studio sync prompt limit", () => {
  it("a NaN limit does not empty the sync prompt", () => {
    const full = promptFor(manifest, { check: "pnpm check" });
    expect(full.length).toBeGreaterThan(0);
    expect(promptFor(manifest, { check: "pnpm check" }, Number.NaN)).toBe(full);
    expect(promptFor(manifest, { check: "pnpm check" }, Number.POSITIVE_INFINITY)).toBe(full);
  });

  it("a finite limit still caps the sync prompt", () => {
    expect(promptFor(manifest, { check: "pnpm check" }, 40).length).toBeLessThanOrEqual(40);
    expect(promptFor(manifest, { check: "pnpm check" }, 40.9).length).toBeLessThanOrEqual(40);
    expect(promptFor(undefined, { check: "pnpm check" }, 40).length).toBeLessThanOrEqual(40);
  });

  it("a negative limit empties the sync prompt instead of slicing from the end", () => {
    expect(promptFor(manifest, { check: "pnpm check" }, -1)).toBe("");
    expect(promptFor(manifest, { check: "pnpm check" }, -50)).toBe("");
    expect(promptFor(manifest, { check: "pnpm check" }, Number.NEGATIVE_INFINITY)).toBe("");
    expect(promptFor(undefined, { check: "pnpm check" }, -1)).toBe("");
  });
});
