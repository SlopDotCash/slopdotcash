import { describe, expect, it } from "vitest";
import { codeOf } from "../../parse.ts";

describe("codeOf", () => {
  it("does not read a four-slash comment as a doc comment", () => {
    expect(codeOf("//// a note\nval x = 1")).toBe("val x = 1");
    expect(codeOf("/// a note\nval x = 1")).toContain("a note");
    expect(codeOf("// a note\nval x = 1")).toBe("val x = 1");
  });
});
