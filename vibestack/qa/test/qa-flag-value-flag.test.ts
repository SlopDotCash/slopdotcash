import { describe, expect, it } from "vitest";
import { parseFlags } from "../cli.ts";

describe("parseFlags", () => {
  it("does not swallow the next flag as a value flag's value", () => {
    expect(() => parseFlags(["--story", "--json"])).toThrow("--story requires a value");
    expect(() => parseFlags(["--story="])).toThrow("--story requires a value");
    expect(parseFlags(["--story=--json", "--json"])).toMatchObject({ story: "--json", json: true });
    expect(parseFlags(["--story", "checkout", "--json"])).toMatchObject({ story: "checkout", json: true });
  });
});
