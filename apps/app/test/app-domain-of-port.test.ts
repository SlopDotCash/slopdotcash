import { describe, expect, it } from "vitest";
import { domainOf } from "../src/head.ts";
describe("domain of port", () => {
  it("the serving domain ignores a hostname port", () => {
    expect(domainOf("slop.tech:8443")).toBe("slop.tech");
    expect(domainOf("slop.cash:443")).toBe("slop.cash");
    expect(domainOf("slop.tech")).toBe("slop.tech");
  });
});
