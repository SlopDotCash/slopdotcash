import { describe, expect, it } from "vitest";
import { graphOfSpec } from "../src/graph.ts";

describe("graphOfSpec payload variants", () => {
  it("reads a variant carrying a payload as that variant", () => {
    const text = [
      "# Door",
      "",
      "## Story: Closing",
      "",
      "### It closes",
      "",
      "```quint",
      "type Status = Open | Closed(int)",
      "type State = { status: Status, count: int }",
      "pure val initial: State = { status: Closed(0), count: 0 }",
      "pure def canClose(s: State): bool = s.status == Open",
      "pure def close(s: State): State = { ...s, status: Closed(1) }",
      "```",
      "",
    ].join("\n");
    const graph = graphOfSpec("spec/door.md", "spec", text);
    expect(graph.nodes.map((n) => [n.id, n.initial ?? false])).toEqual([["Open", false], ["Closed", true]]);
    expect(graph.edges.map((e) => [e.name, e.from, e.to])).toEqual([["close", "Open", "Closed"]]);
  });

  it("does not guess a variant from a malformed payload", () => {
    const text = [
      "# Door", "", "## Story: Closing", "", "### It closes", "",
      "```quint",
      "type Status = Open | Closed(int)xyz)",
      "type State = { status: Status }",
      "pure val initial: State = { status: Open }",
      "```", "",
    ].join("\n");
    const graph = graphOfSpec("spec/door.md", "spec", text);
    expect(graph.nodes.map((n) => n.id)).not.toContain("Closed");
  });

  it("keeps a union payload inside its variant", () => {
    const text = [
      "# Door", "", "## Story: Closing", "", "### It closes", "",
      "```quint",
      "type Status = Open | Closed(int | str)",
      "type State = { status: Status }",
      "pure val initial: State = { status: Closed(0) }",
      "```", "",
    ].join("\n");
    const graph = graphOfSpec("spec/door.md", "spec", text);
    expect(graph.nodes.map((n) => [n.id, n.initial ?? false])).toEqual([["Open", false], ["Closed", true]]);
  });
});
