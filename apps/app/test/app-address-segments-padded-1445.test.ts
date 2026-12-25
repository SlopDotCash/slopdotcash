import { describe, expect, it } from "vitest";
import { openingOf, segmentsOf } from "../src/address.ts";

describe("address segment spelling reading", () => {
  it("reads padded path segments as those segments", () => {
    expect(segmentsOf("/wallet/awards")).toEqual(["wallet", "awards"]);
    expect(segmentsOf("/ wallet / awards ")).toEqual(["wallet", "awards"]);
    expect(segmentsOf("/%20wallet%20")).toEqual(["wallet"]);
    expect(segmentsOf("/")).toEqual([]);
    expect(segmentsOf("/%E0%A4%A")).toBeUndefined();
    expect(openingOf("/ wallet ", "", "")).toMatchObject({ segments: ["wallet"] });
  });
});
