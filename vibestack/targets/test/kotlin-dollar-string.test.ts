import { describe, expect, it } from "vitest";
import { ktStrLit } from "../kotlin.ts";

describe("ktStrLit", () => {
  it("escapes a dollar so Kotlin does not read a template", () => {
    expect(ktStrLit("cost $5 and ${name}")).toBe('"cost \\$5 and \\${name}"');
    expect(ktStrLit("plain")).toBe('"plain"');
    expect(ktStrLit('say "hi"\n')).toBe('"say \\"hi\\"\\n"');
  });
});
