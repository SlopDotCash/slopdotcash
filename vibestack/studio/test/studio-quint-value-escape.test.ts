import { parseDefOrThrow } from "@informalsystems/quint";
import { describe, expect, it } from "vitest";
import { graphOfSpec } from "../src/graph.ts";

describe('studio initial state (spec/index.md, "Story: Preview the app")', () => {
  it.each(["a\\nb", "a\\tb", "\\u0041", "a\\\\b", "a\\qb", "", " ", "a,b"])(
    "reads a quoted initial value as Quint reads it: %j",
    (s) => {
      const d = 'pure val initial = { label: "' + s + '" }';
      const md = ["# Demo", "", "## Domain", "", "### Start", "", "```quint", d, "```"].join("\n");
      const q = (parseDefOrThrow(d) as any).expr.args[1].value;
      const g = graphOfSpec("spec/index.md", "spec", md).initial.label;
      expect([...g].map((c: string) => c.charCodeAt(0))).toEqual(
        [...q].map((c: string) => c.charCodeAt(0)),
      );
    },
  );
});
