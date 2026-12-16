// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { contentsPath } from "../src/value/proofs/encoding.ts";

describe("slopbot contents path segments", () => {
  it('refuses a contents path whose dot segment would collapse onto another endpoint (spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read")', () => {
    expect(contentsPath("acme/widget", "../pulls/1", "abc123")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/../secret.ts", "abc123")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/./index.ts", "abc123")).toBeUndefined();
    expect(contentsPath("acme/widget", "src//index.ts", "abc123")).toBeUndefined();
    expect(contentsPath("acme/widget", "/src/index.ts", "abc123")).toBeUndefined();
    expect(contentsPath("acme/widget", "", "abc123")).toBeUndefined();
    expect(contentsPath("acme/widget", "src/.hidden/index.ts", "abc123")).toBe("/repos/acme/widget/contents/src/.hidden/index.ts?ref=abc123");
    expect(contentsPath("acme/widget", "src/.../index.ts", "abc123")).toBe("/repos/acme/widget/contents/src/.../index.ts?ref=abc123");
  });
});
