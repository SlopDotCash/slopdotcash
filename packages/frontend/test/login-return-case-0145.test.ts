// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it } from "vitest";
import { isLoginPathname, parseNext } from "../src/session/loginReturn.ts";

const origin = "https://slop.cash";

describe("login return spelling", () => {
  it("refuses a login page named in capitals as a return destination", () => {
    expect(isLoginPathname("/LOGIN")).toBe(true);
    expect(parseNext("?next=%2FLogin", origin)).toEqual({ tag: "ForeignOrMalformed" });
  });

  it("keeps the earnings destination named with padding and capitals", () => {
    expect(parseNext("?next=%20Earnings%20", origin)).toEqual({ tag: "SameOriginPath", path: "/earnings" });
  });

  it("still keeps an ordinary destination and refuses a foreign one", () => {
    expect(parseNext("?next=%2Fprojects", origin)).toEqual({ tag: "SameOriginPath", path: "/projects" });
    expect(parseNext("?next=https%3A%2F%2Fevil.example%2Fprojects", origin)).toEqual({ tag: "ForeignOrMalformed" });
  });
});
