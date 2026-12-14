import { describe, expect, it } from "vitest";
import { decodeFromBox, encode } from "../wire.ts";

const sha = "a".repeat(40);

describe("wire result ref", () => {
  it("accepts the refs/vs out ref the box sends", () => {
    expect(decodeFromBox(encode({ t: "result", base: sha, result: sha, ref: "refs/vs/k/out/run1" }, 1)))
      .toEqual({ n: 1, frame: { t: "result", base: sha, result: sha, ref: "refs/vs/k/out/run1" } });
  });

  it("refuses a result ref outside refs/vs or with unclean components", () => {
    for (const ref of ["refs/heads/main", "refs/tags/v1", "main", "", "refs/vs/../heads/main", "refs/vs//out", "refs/vs/k/out.lock", "refs/vs/k:out"]) {
      expect(() => decodeFromBox(JSON.stringify({ n: 1, t: "result", base: sha, result: sha, ref })), ref).toThrow();
    }
  });
});
