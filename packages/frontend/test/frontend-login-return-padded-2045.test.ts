// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it } from "vitest";
import { isLoginPathname, parseNext } from "../src/session/loginReturn.ts";

describe("sign-in return recording spelling", () => {
  it("keeps a padded safe return the same as an ordinary one", () => {
    expect(parseNext("?next=%20%2Fearnings%20", " https://slop.cash ")).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("?next=%20Earnings%20", "https://slop.cash/")).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("?next=%20%2Fprojects%3Fview%3Dall%20", "https://slop.cash")).toEqual({ tag: "SameOriginPath", path: "/projects?view=all" });
    expect(isLoginPathname("/ LOGIN ")).toBe(true);
    expect(isLoginPathname("/%20login%20")).toBe(true);
  });

  it("still refuses a foreign or login destination", () => {
    expect(parseNext("?next=%20%2F%2Fevil.example%20", "https://slop.cash")).toEqual({ tag: "ForeignOrMalformed" });
    expect(parseNext("?next=%2F%20Login%20", "https://slop.cash")).toEqual({ tag: "ForeignOrMalformed" });
    expect(isLoginPathname("/login/extra")).toBe(false);
  });
});
