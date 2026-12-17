import { describe, expect, it } from "vitest";
import { parseNoteText } from "../src/prototypes.ts";
describe("parseNoteText", () => {
  it("counts characters, not UTF-16 code units", () => {
    const note = "\u{1F600}".repeat(1500);
    expect(parseNoteText(note, 400)).toBe(note);
  });
  it("still rejects a note over the character limit", () => {
    expect(() => parseNoteText("\u{1F600}".repeat(2001), 400)).toThrow(/2000 characters/);
    expect(parseNoteText("hello", 400)).toBe("hello");
  });
});
