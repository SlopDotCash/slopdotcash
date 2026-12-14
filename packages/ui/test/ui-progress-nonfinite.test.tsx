import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Progress } from "../src/components/Progress.tsx";

describe("ui progress bar", () => {
  it("a non-finite progress value is indeterminate, not NaN", () => {
    for (const props of [{ value: Number.NaN }, { value: 50, max: 0 }, { value: 50, max: Number.NaN }, { value: Number.POSITIVE_INFINITY }]) {
      const html = renderToString(createElement(Progress, { ...props, "aria-label": "work" }));
      expect(html).not.toContain("NaN");
      expect(html).toContain("indeterminate");
    }
    const half = renderToString(createElement(Progress, { value: 50, max: 100, "aria-label": "work" }));
    expect(half).toContain("scaleX(0.5)");
  });
});
