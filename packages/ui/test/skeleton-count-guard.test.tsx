// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton } from "../src/components/Skeleton.tsx";

const bars = (count: number) => (renderToString(<Skeleton shape="lines" count={count} label="Loading" />).match(/animate-pulse/g) ?? []).length;

describe("Skeleton count", () => {
  it("repeats the shape the counted number of times", () => {
    expect(bars(2)).toBe(2);
    expect(bars(0)).toBe(0);
  });

  it("falls back to the shape default for an unmeasurable count", () => {
    expect(bars(Number.NaN)).toBe(3);
    expect(bars(Number.POSITIVE_INFINITY)).toBe(3);
    expect(bars(-1)).toBe(3);
    expect(bars(2.5)).toBe(3);
  });
});
