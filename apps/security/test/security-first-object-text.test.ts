import { describe, expect, it } from "vitest";
import { firstObjectText } from "../src/analysis/prompts.ts";

describe("firstObjectText", () => {
  it("stops at the end of the first object when later prose has braces", () => {
    const raw = 'Here is the answer: {"summary":"a } brace","nested":{"ok":true}} Hope that helps {note}';
    expect(firstObjectText(raw)).toBe('{"summary":"a } brace","nested":{"ok":true}}');
  });

  it("returns undefined when no object closes", () => {
    expect(firstObjectText('{"summary":"open"')).toBeUndefined();
  });
});
