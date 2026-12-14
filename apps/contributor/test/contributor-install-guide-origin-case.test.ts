// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { describe, expect, it } from "vitest";
import { installGuideOriginOf } from "../src/render/installGuide.ts";

const citation = `spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"`

describe("installGuideOriginOf", () => {
  it(`reads an install guide origin in any letter case (${citation})`, () => {
    expect(["https://slop.cash/projects/slop", "HTTPS://SLOP.CASH/projects/SLOP", "Https://Slop.Cash/projects/Review-Fund", "http://slop.cash/projects/slop", "https://slop.cash.example/projects/slop", "https://slop.cash/projects/slop/extra"].map((value) => installGuideOriginOf(value))).toEqual(["https://slop.cash/projects/slop", "https://slop.cash/projects/slop", "https://slop.cash/projects/review-fund", undefined, undefined, undefined]);
  })
})
