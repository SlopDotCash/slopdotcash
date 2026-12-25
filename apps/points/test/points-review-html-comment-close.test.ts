// spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment"
import { expect, test } from "vitest";
import { substantiveLength, withoutHtmlComments } from "../src/kernels/scoring/reviewBody.ts";

test("text after an abruptly closed HTML comment is substantive review text", () => {
  const text = "This review explains the regression in detail";
  expect(withoutHtmlComments(`<!-->${text}`)).toBe(text);
  expect(withoutHtmlComments(`<!--->${text}`)).toBe(text);
  expect(withoutHtmlComments(`<!-- hidden --!>${text}`)).toBe(text);
  expect(substantiveLength(`<!-->${text}`)).toBe(text.length);
  expect(withoutHtmlComments(`<!-- hidden -->${text}`)).toBe(text);
  expect(withoutHtmlComments(`<!-- hidden ${text}`)).toBe("");
});
