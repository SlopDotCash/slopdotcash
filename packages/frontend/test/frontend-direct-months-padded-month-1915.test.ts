import { describe, expect, it } from "vitest";
import { directMonths } from "../src/screens/projects/summary.ts";

describe("directMonths with a padded contribution month", () => {
  it("merges a padded month spelling into the same month row", () => {
    const transfers = [
      { contributionMonth: "2026-12", amountMicro: "1000000" },
      { contributionMonth: " 2026-12 ", amountMicro: "2000000" },
    ] as never;
    expect(directMonths(transfers)).toEqual([{ month: "2026-12", amountMicro: 3000000n, count: 2 }]);
  });

  it("still groups an ordinary month on its own", () => {
    const transfers = [{ contributionMonth: "2026-11", amountMicro: "500000" }] as never;
    expect(directMonths(transfers)).toEqual([{ month: "2026-11", amountMicro: 500000n, count: 1 }]);
  });
});
