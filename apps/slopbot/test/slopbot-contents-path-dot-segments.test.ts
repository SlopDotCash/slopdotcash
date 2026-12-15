// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { contentsPath } from "../src/value/proofs/encoding.ts";

describe("contentsPath segments", () => {
  it("names no contents path through a dot or empty segment", () => {
    expect(contentsPath("acme/widget", "../../pulls/1", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/../secret.ts", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "./README.md", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "src//a.ts", "main")).toBeUndefined();
    expect(contentsPath("../widget", "README.md", "main")).toBeUndefined();
    expect(contentsPath("acme/widget/extra", "README.md", "main")).toBeUndefined();
  });
  it("still builds the ordinary encoded contents path", () => {
    expect(contentsPath("acme/widget", "src/a b.ts", "feat/x")).toBe("/repos/acme/widget/contents/src/a%20b.ts?ref=feat%2Fx");
    expect(contentsPath("acme/my.repo", ".github/workflows/ci.yml", "main")).toBe("/repos/acme/my.repo/contents/.github/workflows/ci.yml?ref=main");
  });
});
