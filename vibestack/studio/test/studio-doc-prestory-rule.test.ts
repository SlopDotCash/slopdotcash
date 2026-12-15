import { describe, expect, it } from "vitest";
import { nodesOf } from "../src/doc.ts";

describe("nodesOf", () => {
  it("gives a rule before the first story no parent", () => {
    const nodes = nodesOf("spec/one.md", "# One\n\n### It holds\n\nProse.\n\n## Story: Later\n\n### It also holds\n\nMore.\n");
    const [first, story, second] = nodes;
    expect(first).toMatchObject({ kind: "rule", heading: "It holds" });
    expect(first.parent).toBeUndefined();
    expect(story).toMatchObject({ kind: "story", heading: "Story: Later" });
    expect(second.parent).toBe(story.id);
  });
});
