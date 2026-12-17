import { describe, expect, it } from "vitest";
import { fromThisComputer } from "../../device.ts";

describe("fromThisComputer IPv6 loopback spellings", () => {
  it("recognises expanded and mapped loopback forms", () => {
    expect(fromThisComputer("::1")).toBe(true);
    expect(fromThisComputer("0:0:0:0:0:0:0:1")).toBe(true);
    expect(fromThisComputer("0000:0000:0000:0000:0000:0000:0000:0001")).toBe(true);
    expect(fromThisComputer("::FFFF:127.0.0.1")).toBe(true);
    expect(fromThisComputer("0:0:0:0:0:0:0:2")).toBe(false);
    expect(fromThisComputer("::ffff:8.8.8.8")).toBe(false);
    expect(fromThisComputer(undefined)).toBe(false);
  });
});
