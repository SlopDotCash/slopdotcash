import { describe, expect, it } from "vitest";
import { parseCommandString } from "../../run.ts";

describe("parseCommandString", () => {
  it("keeps a backslash a double-quoted argument does not escape with", () => {
    expect(parseCommandString('cmd "a\\nb"')?.args).toEqual(["a\\nb"]);
    expect(parseCommandString('cmd "a\\"b"')?.args).toEqual(['a"b']);
    expect(parseCommandString("cmd 'a\\nb'")?.args).toEqual(["a\\nb"]);
  });
});
