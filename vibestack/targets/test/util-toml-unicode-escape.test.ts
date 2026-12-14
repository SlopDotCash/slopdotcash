import { describe, expect, it } from "vitest";
import { parseTomlStringArray } from "../../util.ts";

describe("parseTomlStringArray escapes", () => {
  it("a TOML unicode escape in a member path names its character", () => {
    const text = '[workspace]\nmembers = ["crates/caf\\u00e9", "crates/plain"]';
    expect(parseTomlStringArray(text, /^\[workspace\]$/iu, "members")).toEqual(["crates/café", "crates/plain"]);
    const literal = "[workspace]\nmembers = ['crates/a\\b']";
    expect(parseTomlStringArray(literal, /^\[workspace\]$/iu, "members")).toEqual(["crates/a/b"]);
  });
});
