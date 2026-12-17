import { describe, expect, it } from "vitest";
import { ipFamily } from "../src/release/evidence/network.ts";
describe("bracketed ip family", () => {
  it("a bracketed ipv6 address names its family", () => {
    expect(ipFamily("[::1]")).toBe(6);
    expect(ipFamily(" ::1 ")).toBe(6);
    expect(ipFamily("127.0.0.1")).toBe(4);
    expect(ipFamily("example.com")).toBe(0);
  });
});
