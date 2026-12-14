// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { validBitcoinAddress } from "../src/projects/owner/definition.ts";

const citation = `spec/backend/projects.md, "Owner revisions publish at once against the expected revision"`;

describe("validBitcoinAddress", () => {
  it(`reads a Bitcoin funding address in its uppercase form (${citation})`, () => {
    expect(["bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "BC1QAR0SRRR7XFKVY5L643LYDNW9RE59GTZZWF5MDQ", "bc1Qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx"].map((value) => validBitcoinAddress(value))).toEqual([true, true, false, false]);
  });
});
