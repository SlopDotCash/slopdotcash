// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { hopsOf } from "../src/kyber/swap.ts";

describe("hopsOf Kyber route", () => {
  it("counts the pools of a nested route", () => {
    expect(hopsOf([[{ pool: "a" }, { pool: "b" }], [{ pool: "c" }]])).toBe(3);
    expect(hopsOf([{ pool: "a" }])).toBe(1);
    expect(hopsOf([])).toBe(0);
  });

  it("names no hop count for entries that are not pools", () => {
    expect(hopsOf([null, "x", [null], 42])).toBeNull();
    expect(hopsOf([[[{ pool: "a" }]]])).toBeNull();
    expect(hopsOf("route")).toBeNull();
    expect(hopsOf(undefined)).toBeNull();
  });
});
