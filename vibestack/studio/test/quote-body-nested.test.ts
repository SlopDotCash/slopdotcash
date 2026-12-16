import { describe, expect, it } from "vitest";
import { quoteBody, stripQuote } from "../src/page/studio.ts";

describe("quoteBody", () => {
  it("round-trips a narrative line that itself starts with a quote marker", () => {
    expect(stripQuote(quoteBody("> quoted\nplain"))).toBe("> quoted\nplain");
  });
  it("still round-trips an ordinary narrative", () => {
    expect(stripQuote(quoteBody("As a user, I want it."))).toBe("As a user, I want it.");
  });
});
