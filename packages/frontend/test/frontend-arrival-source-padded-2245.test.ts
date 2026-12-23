// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";
describe("arrival source recorded padded", () => {
  it("still credits that source", () => {
    expect(sourceOf(" partner-1 ")).toBe("partner-1");
    expect(sourceOf("\tpartner\n")).toBe("partner");
    expect(sourceOf(` ${"a".repeat(32)} `)).toBe("a".repeat(32));
  });
  it("still refuses an uppercase, underscored, over-long or blank source and reads an ordinary one as before", () => {
    expect(sourceOf("partner-1")).toBe("partner-1");
    expect(sourceOf(" Partner ")).toBeNull();
    expect(sourceOf(" partner_1 ")).toBeNull();
    expect(sourceOf(` ${"a".repeat(33)} `)).toBeNull();
    expect(sourceOf(" -partner ")).toBeNull();
    expect(sourceOf("   ")).toBeNull();
    expect(sourceOf("")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
