// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source shape", () => {
  it("keeps a source that starts and ends with a letter or digit", () => {
    expect(sourceOf("list")).toBe("list");
    expect(sourceOf("a")).toBe("a");
    expect(sourceOf("bet-2026")).toBe("bet-2026");
    expect(sourceOf("a".repeat(32))).toBe("a".repeat(32));
    expect(sourceOf("list-")).toBeNull();
    expect(sourceOf("-list")).toBeNull();
    expect(sourceOf("a".repeat(33))).toBeNull();
  });
});
