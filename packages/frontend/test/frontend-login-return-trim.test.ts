// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it } from "vitest";
import { parseNext } from "../src/session/loginReturn.ts";

describe("parseNext whitespace", () => {
  it("lands a return spelled with surrounding whitespace same-origin", () => {
    expect(parseNext("?next=%20%2Fearnings%20", "https://slop.cash")).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("?next=%20earnings%20", "https://slop.cash")).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("?next=%2Fearnings", "https://slop.cash")).toEqual({ tag: "SameOriginPath", path: "/earnings" });
  });
  it("still refuses a padded foreign destination", () => {
    expect(parseNext("?next=%20%2F%2Fevil.example%20", "https://slop.cash")).toEqual({ tag: "ForeignOrMalformed" });
  });
});
