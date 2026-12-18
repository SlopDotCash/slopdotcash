import { describe, expect, it } from "vitest";
import { domainOf } from "../src/head.ts";

describe("domainOf trailing dots", () => {
  it("reads the serving domain past repeated trailing dots", () => {
    expect(domainOf("slop.tech..")).toBe("slop.tech");
    expect(domainOf("slop.tech.")).toBe("slop.tech");
    expect(domainOf("slop.cash..")).toBe("slop.cash");
  });
});
