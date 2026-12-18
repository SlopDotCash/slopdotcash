import { describe, expect, it } from "vitest";
import { indentTextBoxSelection } from "../src/page/Spec.tsx";

describe("indentTextBoxSelection", () => {
  it("indents every selected line instead of deleting the selection", () => {
    expect(indentTextBoxSelection("a\nb\nc", 0, 3)).toEqual({ text: "  a\n  b\nc", start: 2, end: 7 });
  });
  it("still inserts two spaces at a bare cursor", () => {
    expect(indentTextBoxSelection("ab", 1, 1)).toEqual({ text: "a  b", start: 3, end: 3 });
  });
});
