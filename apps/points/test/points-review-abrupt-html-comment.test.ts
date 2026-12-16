import { expect, it } from "vitest";
import { substantiveLength, withoutHtmlComments } from "../src/kernels/scoring/reviewBody.ts";

it('counts review text after an abruptly closed HTML comment (spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment")', () => {
  expect(withoutHtmlComments("<!-->This change looks correct and safe to merge")).toBe("This change looks correct and safe to merge");
  expect(withoutHtmlComments("<!--->This change looks correct and safe to merge")).toBe("This change looks correct and safe to merge");
  expect(withoutHtmlComments("<!-- hidden --!>This change looks correct and safe")).toBe("This change looks correct and safe");
  expect(substantiveLength("<!-->This change looks correct and safe to merge")).toBeGreaterThanOrEqual(20);
  expect(substantiveLength("<!--->This change looks correct and safe to merge")).toBeGreaterThanOrEqual(20);
});

it('still removes ordinary and unterminated HTML comments (spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment")', () => {
  expect(withoutHtmlComments("<!-- hidden -->This change looks correct and safe")).toBe("This change looks correct and safe");
  expect(withoutHtmlComments("<!-- hidden forever This change looks correct and safe")).toBe("");
  expect(substantiveLength("<!-->short")).toBeLessThan(20);
});
