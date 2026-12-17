// spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment"
import { describe, expect, test } from "vitest";
import { substantiveLength } from "../src/kernels/scoring/reviewBody.ts";

describe("substantiveLength HTML scaffolding", () => {
  test("counts no substance in HTML tags alone", () => {
    expect(substantiveLength("<details><summary></summary></details>")).toBe(0);
    expect(substantiveLength('<a title="2 > 1"></a>')).toBe(0);
  });

  test("still counts the text between tags", () => {
    expect(substantiveLength("<p>This change breaks the retry path.</p>")).toBe(34);
  });

  test("keeps a comparison that is not a tag", () => {
    expect(substantiveLength("a < b and c > d, so the guard is backwards here")).toBeGreaterThan(20);
  });

  test("keeps an unterminated tag as text", () => {
    expect(substantiveLength("<details")).toBe(8);
  });
});
