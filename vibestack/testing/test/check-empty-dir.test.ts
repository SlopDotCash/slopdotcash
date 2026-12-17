import { describe, expect, it } from "vitest";
import { parseCheckArgs } from "../../pipeline.ts";

describe("parseCheckArgs empty directory", () => {
  it("rejects an empty positional instead of letting the next one replace it", () => {
    expect(() => parseCheckArgs(["", "apps/web"])).toThrow("check: unexpected empty argument");
    expect(() => parseCheckArgs([""])).toThrow("check: unexpected empty argument");
  });
  it("keeps ordinary directory and flag parsing", () => {
    expect(parseCheckArgs(["apps/web", "--json"])).toMatchObject({ dir: "apps/web", json: true });
    expect(() => parseCheckArgs(["apps/web", "apps/api"])).toThrow("check: unexpected argument apps/api");
  });
});
