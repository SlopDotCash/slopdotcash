import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("owner text stating an amount in another order", () => {
  it("still adds no amount to an unfunded month", () => {
    expect(withoutAmounts("We pay 100$. Join us.", undefined)).toBe("Join us.");
    expect(withoutAmounts("Budget is USD 100. Join us.", undefined)).toBe("Join us.");
    expect(withoutAmounts("We pay $100. Join us.", undefined)).toBe("Join us.");
    expect(withoutAmounts("We pay 100 dollars. Join us.", undefined)).toBe("Join us.");
  });
  it("keeps sentences that state no amount word for word", () => {
    expect(withoutAmounts("Join us. Bring a friend.", undefined)).toBe("Join us. Bring a friend.");
    expect(withoutAmounts("Version 2 is out. Join us.", undefined)).toBe("Version 2 is out. Join us.");
  });
});
