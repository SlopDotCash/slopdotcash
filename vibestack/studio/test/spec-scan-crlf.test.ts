import { describe, expect, it } from "vitest";
import { scanSpec } from "../../scan.ts";

describe("scanSpec with CRLF line endings", () => {
  it("reads a quint fence and its closing fence, keeping the original line text", () => {
    const lines = scanSpec("## Story\r\n\r\n```quint\r\nx = 1\r\n```\r\n");
    expect(lines.map((line) => line.kind)).toEqual(["story", "prose", "open quint", "quint", "close", "prose"]);
    expect(lines[2]?.text).toBe("```quint\r");
  });

  it("reads a tilde fence and a rule heading with CRLF endings", () => {
    const lines = scanSpec("### Rule\r\n~~~quint\r\nx = 1\r\n~~~\r\n");
    expect(lines.map((line) => line.kind)).toEqual(["rule", "open quint", "quint", "close", "prose"]);
  });
});
