import { describe, expect, it } from "vitest";
import { parseCommandString } from "../../run.ts";

describe("parseCommandString double-quoted backslash", () => {
  it("keeps a backslash before an ordinary character inside double quotes", () => {
    expect(parseCommandString(String.raw`cmd "a\nb" "c\$d" "e\"f" "g\\h" "i\`j"`)).toEqual({
      command: "cmd",
      args: [String.raw`a\nb`, "c$d", 'e"f', String.raw`g\h`, "i`j"],
      env: {},
    });
    expect(parseCommandString(String.raw`KEY="a\nb" cmd x`)).toEqual({
      command: "cmd",
      args: ["x"],
      env: { KEY: String.raw`a\nb` },
    });
  });
});
