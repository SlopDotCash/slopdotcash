// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { contentsPath } from "../src/value/proofs/encoding.ts";

describe("contentsPath", () => {
  it("still names an ordinary file, including a dotfile directory", () => {
    expect(contentsPath("acme/widget", ".github/workflows/ci.yml", "main")).toBe(
      "/repos/acme/widget/contents/.github/workflows/ci.yml?ref=main",
    );
  });

  it("refuses a path or repository that walks out with dot or empty segments", () => {
    for (const path of ["../secret.txt", "src/../../secret.txt", "./src/a.ts", "src//a.ts", "/src/a.ts", "src/a.ts/", ""]) {
      expect(contentsPath("acme/widget", path, "main")).toBeUndefined();
    }
    for (const repository of ["../widget", "acme/..", "acme/widget/extra", "acme/", "/widget", "widget"]) {
      expect(contentsPath(repository, "src/a.ts", "main")).toBeUndefined();
    }
    expect(contentsPath("acme/widget", "src/a.ts", "")).toBeUndefined();
  });
});
