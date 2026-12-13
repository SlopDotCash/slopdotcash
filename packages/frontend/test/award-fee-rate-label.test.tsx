// @vitest-environment happy-dom
// spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { AwardAmounts } from "../src/screens/funding/awards/AwardAmounts.tsx";
import { monthsBetween, poolFeePercent } from "../src/screens/funding/awards/month.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("award fee rate label", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const render = async (period: string) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() =>
      Promise.resolve().then(() =>
        root?.render(<AwardAmounts gross="600 USDC" net="540 USDC" fee="60 USDC" feePercent={poolFeePercent(period)} />),
      ),
    );
    return container;
  };

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("names the reward month's pool fee rate beside the fee amount (spec/settlement/money.md, \"The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027\")", async () => {
    expect(poolFeePercent("2026-12")).toBe(2);
    expect(poolFeePercent("2027-01")).toBe(10);
    const december = await render("2026-12");
    expect(december.textContent).toContain("Fee (2%)");
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    const january = await render("2027-01");
    expect(january.textContent).toContain("Fee (10%)");
    expect(january.textContent).not.toContain("Fee (2%)");
  });
});

describe("months between award periods (run275)", () => {
  it("an endpoint that is not a real month names no months", () => {
    expect(monthsBetween("2026-13", "2027-01")).toEqual([]);
    expect(monthsBetween("2026-1", "2026-12")).toEqual([]);
    expect(monthsBetween("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthsBetween("2027-02", "2026-11")).toEqual([]);
  });
});
