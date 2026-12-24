import { describe, expect, it } from "vitest";
import { eligibilityWord } from "../src/screens/home/listing.ts";

describe("eligibilityWord with a recorded eligibility spelling", () => {
  it("reads a padded, case-variant critical eligibility as Critical", () => {
    expect(eligibilityWord({ eligibility: " Critical-Loss-Of-Funds " } as never)).toBe("Critical");
  });

  it("still reads the ordinary spellings as before", () => {
    expect(eligibilityWord({ eligibility: "critical-loss-of-funds" } as never)).toBe("Critical");
    expect(eligibilityWord({ eligibility: "high" } as never)).toBe("Finding");
  });
});
