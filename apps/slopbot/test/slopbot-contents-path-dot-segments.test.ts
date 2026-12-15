// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { contentsPath } from "../src/value/proofs/encoding.ts";

describe("contentsPath dot segments", () => {
  it("refuses a path or repository that climbs out of the contents endpoint", () => {
    expect(contentsPath("acme/widget", "../secret", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/../../secret", "main")).toBeUndefined();
    expect(contentsPath("acme/widget/../../x", "a.ts", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "./a.ts", "main")).toBeUndefined();
  });

  it("keeps ordinary and dotted file names", () => {
    expect(contentsPath("acme/widget", "src/a b.ts", "feat/x")).toBe("/repos/acme/widget/contents/src/a%20b.ts?ref=feat%2Fx");
    expect(contentsPath("acme/widget", "src/..hidden/a..b.ts", "main")).toBe("/repos/acme/widget/contents/src/..hidden/a..b.ts?ref=main");
  });
});
