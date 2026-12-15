import { describe, expect, it } from "vitest";
import { parseInitArgs } from "../../commands.ts";

describe("parseInitArgs --exclude", () => {
  it("refuses a list that names no directory", () => {
    expect(() => parseInitArgs(["--exclude=,,,"])).toThrow("--exclude");
    expect(() => parseInitArgs(["--exclude", " , "])).toThrow("--exclude");
    expect(parseInitArgs(["--exclude=a, b"]).options.exclude).toEqual(["a", "b"]);
  });
});
