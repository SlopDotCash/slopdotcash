import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("owner amounts in the other currency order", () => {
  it("drops the sentence that states the amount and keeps the rest", () => {
    expect(withoutAmounts("We pay 100€ each month. Merged work counts.", undefined)).toBe("Merged work counts.");
    expect(withoutAmounts("The pool is USD 100 monthly. Merged work counts.", undefined)).toBe("Merged work counts.");
    expect(withoutAmounts("We pay $100 each month. Merged work counts.", undefined)).toBe("Merged work counts.");
    expect(withoutAmounts("Merged work counts every month.", undefined)).toBe("Merged work counts every month.");
  });
});
