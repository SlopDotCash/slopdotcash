// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { contentsPath } from "../src/value/proofs/encoding.ts";

describe("contentsPath segment shape", () => {
  it("refuses dot and empty segments that would walk out of the contents endpoint", () => {
    expect(contentsPath("acme/widget", "src/../secret.txt", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "../secret.txt", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "./README.md", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "/README.md", "main")).toBeUndefined();
    expect(contentsPath("acme/widget", "src//index.ts", "main")).toBeUndefined();
    expect(contentsPath("../widget", "README.md", "main")).toBeUndefined();
    expect(contentsPath("acme/widget/extra", "README.md", "main")).toBeUndefined();
    expect(contentsPath("acme", "README.md", "main")).toBeUndefined();
  });

  it("keeps ordinary and dotted file names working", () => {
    expect(contentsPath("acme/widget", "src/a b.ts", "abc123")).toBe("/repos/acme/widget/contents/src/a%20b.ts?ref=abc123");
    expect(contentsPath("acme/widget", "src/.hidden/file.test.ts", "main")).toBe("/repos/acme/widget/contents/src/.hidden/file.test.ts?ref=main");
    expect(contentsPath("acme/widget", ".../notes.md", "main")).toBe("/repos/acme/widget/contents/.../notes.md?ref=main");
  });
});
