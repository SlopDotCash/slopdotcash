import { describe, expect, it } from "vitest";
import { parseCommandString } from "../../run.ts";

describe("parseCommandString backslash escapes", () => {
  it("keeps a backslash-escaped space inside one argument and one env value", () => {
    expect(parseCommandString(String.raw`cmd a\ b`)).toEqual({ command: "cmd", args: ["a b"], env: {} });
    expect(parseCommandString(String.raw`KEY=a\ b cmd x`)).toEqual({ command: "cmd", args: ["x"], env: { KEY: "a b" } });
    expect(parseCommandString(String.raw`cmd a\\b \"quoted\"`)).toEqual({ command: "cmd", args: ["a\\b", "\"quoted\""], env: {} });
    expect(parseCommandString(String.raw`cmd "a\nb" 'c\nd' plain`)).toEqual({
      command: "cmd",
      args: ["a\\nb", "c\\nd", "plain"],
      env: {},
    });
    expect(parseCommandString("KEY=\"a b\" cmd 'x y'")).toEqual({ command: "cmd", args: ["x y"], env: { KEY: "a b" } });
  });
});
