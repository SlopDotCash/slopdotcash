// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it } from "vitest";
import { isLoginPathname, parseNext } from "../src/session/loginReturn.ts";

describe("login return recorded padded or in another case", () => {
  it("recognises the login page in any spelling", () => {
    expect(isLoginPathname("/ LOGIN ")).toBe(true);
    expect(isLoginPathname("/login/extra")).toBe(false);
    expect(parseNext("?next=%2FLOGIN", "https://slop.cash")).toEqual({ tag: "ForeignOrMalformed" });
  });

  it("keeps the earnings destination in any spelling", () => {
    expect(parseNext("?next=%20Earnings%20", "https://slop.cash")).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("?next=%20", "https://slop.cash")).toEqual({ tag: "ForeignOrMalformed" });
  });
});
