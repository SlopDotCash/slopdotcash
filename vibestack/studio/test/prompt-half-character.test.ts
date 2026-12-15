import { describe, expect, it } from "vitest";
import { promptFor } from "../src/doc.ts";

describe("promptFor", () => {
  it("does not end a request cut to its limit in half a character", () => {
    const full = promptFor(undefined, { check: "check 😀 done" });
    const at = full.indexOf("😀");
    const cut = promptFor(undefined, { check: "check 😀 done" }, at + 1);
    expect(cut).toBe(full.slice(0, at));
    expect(/[\uD800-\uDBFF]$/.test(cut)).toBe(false);
  });

  it("keeps a whole character that fits the limit", () => {
    const full = promptFor(undefined, { check: "check 😀 done" });
    const at = full.indexOf("😀");
    expect(promptFor(undefined, { check: "check 😀 done" }, at + 2)).toBe(full.slice(0, at + 2));
  });
});
