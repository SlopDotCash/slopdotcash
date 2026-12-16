import { describe, expect, it } from "vitest";
import { promptFor } from "../src/doc.ts";

describe("promptFor", () => {
  it("a prompt is never longer than its limit, with or without a manifest", () => {
    expect(promptFor(undefined, { check: "pnpm check" }, 10)).toHaveLength(10);
    expect(promptFor(undefined, { check: "pnpm check" }, -1)).toBe("");
    const manifest = { published: "now", changes: [], regenerate: [], code: [], citations: [] };
    expect(promptFor(manifest, { check: "pnpm check" }, -1)).toBe("");
    expect(promptFor(undefined, { check: "pnpm check" })).toContain("pnpm check");
  });
});
