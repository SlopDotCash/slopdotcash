import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe("Markdown agent-instruction surfaces", () => {
  it("classifies .md, .mdx, and .markdown files as agent instructions", () => {
    expect(surfacesOf("AGENTS.md")).toEqual(["agentInstructions", "source"]);
    expect(surfacesOf("docs/AGENTS.mdx")).toEqual(["agentInstructions", "source"]);
    expect(surfacesOf("docs/guide.markdown")).toEqual(["agentInstructions", "source"]);
  });

  it("does not classify a Markdown name buried in another extension", () => {
    expect(surfacesOf("docs/notes.md.txt")).toEqual([]);
    expect(surfacesOf("src/main.ts")).toEqual(["source"]);
  });
});
