import { describe, expect, it } from "vitest";
import { imageOf } from "../image.ts";

const machine = (savedAt: string) => ({
  providers: {
    boat: {
      kind: "boat",
      templates: { repo: "vs-repo-1" },
      templateFacts: { repo: { name: "vs-repo-1", savedAt, setup: "s", provision: "p", node: "26.13.1", specResults: 3, depot: "/home/x/depot" } },
    },
  },
}) as never;

describe("imageOf", () => {
  it("reads a saved-at that is not a date as unknown", () => {
    expect(imageOf(machine("not-a-date"), "boat", "repo")?.savedAt).toBe("");
    expect(imageOf(machine("2026-12-16T00:00:00.000Z"), "boat", "repo")?.savedAt).toBe("2026-12-16T00:00:00.000Z");
  });
});
