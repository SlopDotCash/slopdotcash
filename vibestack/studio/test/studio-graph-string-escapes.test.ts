import { describe, expect, it } from "vitest";
import { graphOfSpec } from "../src/graph.ts";

describe("graphOfSpec initial state", () => {
  it("reads a Quint string literal as the string it names, escapes included", () => {
    const text = [
      "# Spec",
      "",
      "## Story: One",
      "",
      "### It starts named",
      "",
      "```quint",
      String.raw`pure val initial = { name: "a\nb \"q\"", count: 0 }`,
      "```",
      "",
    ].join("\n");
    expect(graphOfSpec("spec/one.md", "spec", text).initial).toEqual({ name: 'a\nb "q"', count: 0 });
  });
});
