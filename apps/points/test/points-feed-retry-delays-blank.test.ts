// spec/points/window.md, "A hosted feed outage is read again on the configured delays; any other failure stops at once"
import { describe, expect, it } from "vitest";
import { feedRetryDelaysOf } from "../src/collect/feeds/authoritative.vibe";

describe("feedRetryDelaysOf", () => {
  it("a blank entry is not a zero delay and a hex or exponent entry is not a delay", () => {
    expect(feedRetryDelaysOf("100,,200")).toBeUndefined();
    expect(feedRetryDelaysOf("100,")).toBeUndefined();
    expect(feedRetryDelaysOf("0x10,200")).toBeUndefined();
    expect(feedRetryDelaysOf("1e3,200")).toBeUndefined();
    expect(feedRetryDelaysOf("+5,200")).toBeUndefined();
    expect(feedRetryDelaysOf("5.0,200")).toBeUndefined();
  });
  it("still reads plain decimal delays, padded or zero", () => {
    expect(feedRetryDelaysOf("100, 200,300")).toEqual([100, 200, 300]);
    expect(feedRetryDelaysOf("0")).toEqual([0]);
  });
});
