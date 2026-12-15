// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { validRole } from "../src/kernels/jupiterPolicy.ts";

const signer = { name: "authority", writable: true, signer: true, optional: false };
const keys = ["wallet", "mint"];

describe("route role header counts", () => {
  it("refuses a signer role when the header signs nobody", () => {
    expect(validRole(signer, 0, keys, 0, 0, 2, 1, 0)).toBe(false);
  });
  it("refuses impossible header counts and indices", () => {
    expect(validRole(signer, 0.5, keys, 1, 0, 2, 1, 0)).toBe(false);
    expect(validRole(signer, 0, keys, 1, 2, 2, 1, 0)).toBe(false);
    expect(validRole(signer, 0, keys, 3, 0, 2, 0, 0)).toBe(false);
    expect(validRole(signer, 0, keys, 1, 0, 2, 2, 0)).toBe(false);
  });
  it("still accepts a writable signer and refuses a readonly account as writable", () => {
    expect(validRole(signer, 0, keys, 1, 0, 2, 1, 0)).toBe(true);
    expect(validRole({ ...signer, signer: false }, 1, keys, 1, 0, 2, 1, 0)).toBe(false);
  });
});
