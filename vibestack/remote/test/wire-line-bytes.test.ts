import { describe, expect, it } from "vitest";
import { lineReader } from "../wire.ts";

describe("lineReader", () => {
  it("counts a line's bytes, not its characters, against the limit", () => {
    const lines: string[] = [];
    const read = lineReader((line) => lines.push(line), { maxLength: 4 });
    read("éé\n");
    expect(lines).toEqual(["éé"]);
    expect(() => read("ééé\n")).toThrow(/byte limit/);
  });

  it("counts a pending line's bytes before its newline arrives", () => {
    const read = lineReader(() => {}, { maxLength: 4 });
    expect(() => read("ééé")).toThrow(/byte limit/);
  });
});
