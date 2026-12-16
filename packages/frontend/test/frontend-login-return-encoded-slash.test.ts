import { describe, expect, it } from "vitest";
import { parseNext } from "../src/session/loginReturn.ts";
describe("login return encoded slash", () => {
  it("an encoded slash cannot smuggle the login path", () => {
    const search = `?next=${encodeURIComponent("/login%2f")}`;
    expect(parseNext(search, "https://slop.cash")).toEqual({ tag: "ForeignOrMalformed" });
    expect(parseNext("?next=/projects", "https://slop.cash")).toEqual({ tag: "SameOriginPath", path: "/projects" });
  });
});
