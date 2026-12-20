import { describe, expect, it } from "vitest";
import { parseCommandString } from "../../run.ts";

describe("parseCommandString unquoted escape", () => {
  it("keeps a backslash-escaped space or quote inside one token", () => {
    expect(parseCommandString(String.raw`tool a\ b`)).toEqual({ command: "tool", args: ["a b"], env: {} });
    expect(parseCommandString(String.raw`tool a\'b`)).toEqual({ command: "tool", args: ["a'b"], env: {} });
    expect(parseCommandString(String.raw`FOO=a\ b tool`)).toEqual({ command: "tool", args: [], env: { FOO: "a b" } });
    expect(parseCommandString(String.raw`tool C:\path\file`)).toEqual({ command: "tool", args: [String.raw`C:\path\file`], env: {} });
  });
});
