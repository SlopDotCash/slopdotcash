import { expect, it } from "vitest";
import { createCannedMatcher } from "../fixtures.ts";

it("refuses an empty textContains needle instead of matching every request", () => {
  for (const textContains of ["", [], ["hello", ""]] as const) {
    expect(() =>
      createCannedMatcher({ rules: [{ textContains, respond: "catchall" }, { textContains: "hello", respond: "hello" }] }),
    ).toThrow("empty textContains needle");
  }
  const matcher = createCannedMatcher({ rules: [{ textContains: "hello", respond: "hello" }] });
  expect(matcher.match({ text: "say hello" })).toBe("hello");
  expect(() => matcher.match({ text: "unrelated" })).toThrow("unmatched request");
});
