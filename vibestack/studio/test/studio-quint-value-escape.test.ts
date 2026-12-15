import { describe, expect, it } from "vitest";
import { parseQuintValue } from "../src/graph.ts";

describe("parseQuintValue", () => {
  it("reads an escaped string as the string it spells", () => {
    expect(parseQuintValue('{ label: "a\\nb", quote: "\\"x\\"", plain: "y" }')).toEqual({
      label: "a\nb",
      quote: '"x"',
      plain: "y",
    });
    expect(parseQuintValue("List(1, true)")).toEqual([1, true]);
  });
});
