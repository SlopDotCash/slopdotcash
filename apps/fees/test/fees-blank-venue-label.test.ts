// spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"
import { describe, expect, it } from "vitest";
import { venuesOf } from "../src/solana/bytes.ts";
const step = (label: unknown) => ({ swapInfo: { label } });
describe("blank venue label", () => {
  it("blank labels name no venue and crowd out none", () => {
    expect(venuesOf([...new Array(8).fill(step("  ")), step("Raydium")])).toEqual(["Raydium"]);
    expect(venuesOf([step(""), step("Orca")])).toEqual(["Orca"]);
  });
  it("blank-rendering labels name no venue either", () => {
    expect(venuesOf([step("\u200B"), step("Orca")])).toEqual(["Orca"]);
    expect(venuesOf([...new Array(8).fill(step("\u200B")), step("Raydium")])).toEqual(["Raydium"]);
    expect(venuesOf([step("\u2060\u2800"), step("Orca")])).toEqual(["Orca"]);
  });
  it("named venues still list in order", () => {
    expect(venuesOf([step("Orca"), step("Raydium")])).toEqual(["Orca", "Raydium"]);
    expect(venuesOf("nope")).toEqual([]);
  });
});
