import { describe, expect, it } from "vitest";
import { exactPin } from "../src/scanner/acquire/objects.ts";
const sha = "a".repeat(40);
describe("exact pin repository spelling", () => {
  it("refuses owner and name spellings GitHub cannot have", () => {
    expect(exactPin("octo_cat/repo", sha)).toBe(false);
    expect(exactPin("-octo/repo", sha)).toBe(false);
    expect(exactPin("octo-/repo", sha)).toBe(false);
    expect(exactPin("oc--to/repo", sha)).toBe(false);
    expect(exactPin("octo/repo.git", sha)).toBe(false);
    expect(exactPin("octo/...", sha)).toBe(false);
  });
  it("ordinary pins still pass", () => {
    expect(exactPin("octo-cat/repo.js", sha)).toBe(true);
    expect(exactPin("a/b", sha)).toBe(true);
  });
});
