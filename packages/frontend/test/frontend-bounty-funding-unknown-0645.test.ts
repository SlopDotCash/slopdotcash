import { describe, expect, it } from "vitest";
import { bountyFundingLabel } from "../src/screens/home/listing.ts";

const label = (state: string) => bountyFundingLabel({ funding: { state } } as never);

describe("bounty funding label", () => {
  it("names only verified funding as funded", () => {
    expect(label("pledged")).toBe("Pledged");
    expect(label("verified")).toBe("Funded");
    expect(label("verified-available")).toBe("Funded");
    expect(label("unfunded")).toBe("Funding unconfirmed");
    expect(label(" ")).toBe("Funding unconfirmed");
    expect(label("unknown-state")).toBe("Funding unconfirmed");
  });
});
