import { describe, expect, it } from "vitest";
import { isLoginPathname, parseNext } from "../src/session/loginReturn.ts";

describe("the sign-in page named in capitals", () => {
  it("is still recognised and refused as a return destination", () => {
    expect(isLoginPathname("/LOGIN")).toBe(true);
    expect(isLoginPathname("/Login/")).toBe(true);
    expect(isLoginPathname("/login")).toBe(true);
    expect(isLoginPathname("/earnings")).toBe(false);
    expect(isLoginPathname("/login/extra")).toBe(false);
    expect(parseNext("?next=%2FLOGIN", "https://example.com")).toEqual({ tag: "ForeignOrMalformed" });
    expect(parseNext("?next=/projects", "https://example.com")).toEqual({ tag: "SameOriginPath", path: "/projects" });
  });
});
