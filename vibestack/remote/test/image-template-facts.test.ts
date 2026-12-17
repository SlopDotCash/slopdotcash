import { describe, expect, it } from "vitest";
import { imageOf } from "../image.ts";

describe("imageOf", () => {
  it("reads an image recorded only in templateFacts", () => {
    const facts = { name: "img-a", savedAt: "2026-12-17T00:00:00Z", setup: "s", provision: "p", node: "v1", specResults: 3, depot: "/depot" };
    const machine = { providers: { boat: { kind: "boat", templates: {}, templateFacts: { repo: facts } } } };
    expect(imageOf(machine as never, "boat", "repo")).toEqual(facts);
  });
  it("still reads a template-only image and ignores mismatched facts", () => {
    const machine = { providers: { boat: { kind: "boat", templates: { repo: "img-a" }, templateFacts: { repo: { name: "img-b", savedAt: "2026-12-17T00:00:00Z" } } } } };
    expect(imageOf(machine as never, "boat", "repo")?.name).toBe("img-a");
    expect(imageOf(machine as never, "boat", "missing")).toBeNull();
  });
});
