import { describe, expect, it } from "vitest";
import { parseInitArgs } from "../../commands.ts";

describe("parseInitArgs --exclude", () => {
  it("refuses a value with no directory names, and keeps real names", () => {
    expect(() => parseInitArgs(["--exclude", ",,"])).toThrow("init: --exclude requires one or more comma-separated directory names");
    expect(() => parseInitArgs(["--exclude= , "])).toThrow("init: --exclude requires one or more comma-separated directory names");
    expect(parseInitArgs(["--exclude", "a, b"]).options.exclude).toEqual(["a", "b"]);
  });
});
