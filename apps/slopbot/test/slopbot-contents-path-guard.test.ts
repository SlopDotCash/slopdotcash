// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { contentsPath } from "../src/value/proofs/encoding.ts";

describe("contents path", () => {
  it("refuses a repository or path that climbs out of the contents route", () => {
    expect(contentsPath("../../etc", "../secret", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/../secret", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "", "main")).toBeUndefined();
    expect(contentsPath("acme/widget/extra", "README.md", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/a b.ts", "main")).toBe("/repos/acme/widget/contents/src/a%20b.ts?ref=main");
  });
});
