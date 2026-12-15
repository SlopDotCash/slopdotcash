import { describe, expect, it } from "vitest";
import { refusesUpload } from "../client.ts";

describe("refusesUpload", () => {
  it("takes the asked-for upload however the yes is capitalised", () => {
    const big = 60 * 1024 * 1024;
    expect(refusesUpload(big, { VSR_UPLOAD_HISTORY: "TRUE" })).toBe(false);
    expect(refusesUpload(big, { VSR_UPLOAD_HISTORY: " Yes " })).toBe(false);
    expect(refusesUpload(big, { VSR_UPLOAD_HISTORY: "no" })).toBe(true);
    expect(refusesUpload(1, {})).toBe(false);
  });
});
