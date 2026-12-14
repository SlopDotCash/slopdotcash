import { describe, expect, it } from "vitest";
import { changes } from "../src/testing/github/diff.ts";

describe("GitHub fake changed-file order", () => {
  it("lists changed files in byte order, not locale order", () => {
    const names = ["a.txt", "B.txt", "_x.txt", "-x.txt", "Z.txt"];
    const after = new Map(names.map((name) => [name, new TextEncoder().encode("x\n")]));
    expect(changes(new Map(), after).map((entry) => entry.filename)).toEqual(["-x.txt", "B.txt", "Z.txt", "_x.txt", "a.txt"]);
  });
});
