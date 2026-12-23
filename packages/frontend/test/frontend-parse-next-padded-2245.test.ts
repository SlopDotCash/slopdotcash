// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it } from "vitest";
import { parseNext } from "../src/session/loginReturn.ts";
const origin = "https://slop.cash";
const foreign = { tag: "ForeignOrMalformed" };
describe("sign-in return destination recorded padded", () => {
  it("still returns there", () => {
    expect(parseNext("?next=%20%2Finbox%20", origin)).toEqual({ tag: "SameOriginPath", path: "/inbox" });
    expect(parseNext("?next=%20earnings%20", origin)).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("?next=%09%2Faccount%23wallets%0A", origin)).toEqual({ tag: "SameOriginPath", path: "/account#wallets" });
  });
  it("still refuses a padded foreign, protocol-relative, script or login destination", () => {
    expect(parseNext("?next=%20%2F%2Fevil.test%20", origin)).toEqual(foreign);
    expect(parseNext("?next=%20https%3A%2F%2Fevil.test%2Finbox%20", origin)).toEqual(foreign);
    expect(parseNext("?next=%20javascript%3Aalert(1)%20", origin)).toEqual(foreign);
    expect(parseNext("?next=%20%2Flogin%20", origin)).toEqual(foreign);
    expect(parseNext("?next=%20%20", origin)).toEqual(foreign);
  });
  it("still reads an ordinary destination exactly as before", () => {
    expect(parseNext("?next=%2Finbox", origin)).toEqual({ tag: "SameOriginPath", path: "/inbox" });
    expect(parseNext("?next=earnings", origin)).toEqual({ tag: "SameOriginPath", path: "/earnings" });
    expect(parseNext("", origin)).toEqual(foreign);
  });
});
