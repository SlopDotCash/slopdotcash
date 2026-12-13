import { describe, expect, it } from "vitest";
import { stripJsonc } from "../../tasks.ts";

describe("stripJsonc", () => {
  it("removes trailing commas without touching commas inside strings", () => {
    expect(JSON.parse(stripJsonc('{"a":"x,]","b":1,}'))).toEqual({ a: "x,]", b: 1 });
    expect(JSON.parse(stripJsonc('{"a":"x,}","b":1,} // c'))).toEqual({ a: "x,}", b: 1 });
    expect(JSON.parse(stripJsonc('{"tasks":{"build":{"env":["A,]"]}},}'))).toEqual({ tasks: { build: { env: ["A,]"] } } });
  });
});

describe("stripJsonc block comments (run269)", () => {
  it("a block comment separates tokens instead of joining them", () => {
    expect(stripJsonc("[1/*x*/2]")).toBe("[1 2]");
    expect(() => JSON.parse(stripJsonc("[1/*x*/2]"))).toThrow();
    expect(JSON.parse(stripJsonc('{"a":/*x*/1,}'))).toEqual({ a: 1 });
  });
});
