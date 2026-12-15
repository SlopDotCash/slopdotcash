import { describe, expect, it } from "vitest";
import { lineReader } from "../wire.ts";

describe("wire lineReader", () => {
  it("does not hand a line over again after its handler throws", () => {
    const seen: string[] = [];
    const read = lineReader((line) => {
      seen.push(line);
      if (line === "one") throw new Error("boom");
    });
    expect(() => read("one\ntwo\n")).toThrow("boom");
    read("three\n");
    expect(seen).toEqual(["one", "two", "three"]);
  });
});
