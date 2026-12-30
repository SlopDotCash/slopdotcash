import { describe, expect, it } from "vitest";
import { stripJsonc } from "../../tasks.ts";

describe("stripJsonc", () => {
  it("removes trailing commas without touching commas inside strings", () => {
    expect(JSON.parse(stripJsonc('{"a":"x,]","b":1,}'))).toEqual({ a: "x,]", b: 1 });
    expect(JSON.parse(stripJsonc('{"a":"x,}","b":1,} // c'))).toEqual({ a: "x,}", b: 1 });
    expect(JSON.parse(stripJsonc('{"tasks":{"build":{"env":["A,]"]}},}'))).toEqual({ tasks: { build: { env: ["A,]"] } } });
  });

  it("reads a BOM-prefixed turbo.jsonc like a plain one", () => {
    expect(JSON.parse(stripJsonc("\uFEFF{\"tasks\":{\"build\":{}},} // c"))).toEqual({ tasks: { build: {} } });
  });
});
