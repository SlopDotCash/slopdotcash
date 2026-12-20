// spec/operations/release.md, "Served bytes are verified against the deployment's own source"
import { describe, expect, it } from "vitest";
import { ipFamily } from "../src/release/evidence/network.ts";

describe("IP family", () => {
  it("reads a padded address as the address", () => {
    expect(ipFamily(" 127.0.0.1 ")).toBe(4);
    expect(ipFamily(" ::1 ")).toBe(6);
    expect(ipFamily("127.0.0.1")).toBe(4);
    expect(ipFamily("   ")).toBe(0);
  });
});
