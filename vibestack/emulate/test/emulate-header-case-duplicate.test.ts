import { describe, expect, it } from "vitest";
import { parseHeaderFlags } from "../cli.ts";

describe("parseHeaderFlags", () => {
  it("keeps one entry when a header repeats in another case, last value wins", () => {
    expect(parseHeaderFlags(["X-Api-Key: one", "x-api-key: two", "Accept: text/plain"]))
      .toEqual({ "x-api-key": "two", Accept: "text/plain" });
  });
});
