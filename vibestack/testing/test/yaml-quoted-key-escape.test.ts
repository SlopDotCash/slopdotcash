import { describe, expect, it } from "vitest";
import { splitYamlEntry } from "../../util.ts";

describe("splitYamlEntry quoted keys", () => {
  it("parses a double-quoted key containing an escaped quote", () => {
    expect(splitYamlEntry('"a\\"b": 1.0.0')).toEqual(['a"b', "1.0.0"]);
  });
  it("allows space before the colon and keeps single-quote escapes", () => {
    expect(splitYamlEntry("'a''b' : 2.0.0")).toEqual(["a'b", "2.0.0"]);
    expect(splitYamlEntry("plain: 3.0.0")).toEqual(["plain", "3.0.0"]);
    expect(splitYamlEntry('"unterminated: 4.0.0')).toBeUndefined();
  });
});
