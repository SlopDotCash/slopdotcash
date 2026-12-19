import { describe, expect, it } from "vitest";
import { parseCommandString } from "../../run.ts";

describe("parseCommandString empty command", () => {
  it("refuses a quoted empty command while keeping empty arguments and env values", () => {
    expect(parseCommandString("'' arg")).toBeUndefined();
    expect(parseCommandString('"" arg')).toBeUndefined();
    expect(parseCommandString("KEY='' cmd ''")).toEqual({ command: "cmd", args: [""], env: { KEY: "" } });
  });
});
