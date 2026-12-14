import { describe, expect, it } from "vitest";
import { specImports } from "../src/scanner/inputs/paths.ts";

describe("security scanner spec imports", () => {
  it("a quint block in a CRLF spec still names its imports", () => {
    const crlf = "# Spec\r\n\r\n```quint\r\nimport a from \"./a.qnt\"\r\nimport b from \"./b.qnt\"\r\n```\r\n";
    expect(specImports(crlf)).toEqual(["./a.qnt", "./b.qnt"]);
    const lf = "```quint\nimport a from \"./a.qnt\"\n```\n";
    expect(specImports(lf)).toEqual(["./a.qnt"]);
  });
});
