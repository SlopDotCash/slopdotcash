import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BarChart } from "../src/components/BarChart.tsx";

describe("BarChart", () => {
  it("keeps finite bars at their heights when another bar is not a finite count", () => {
    const html = renderToStaticMarkup(
      createElement(BarChart, {
        label: "Activity",
        bars: [
          { label: "Mon: 2", value: 2 },
          { label: "Tue: unknown", value: Number.NaN },
          { label: "Wed: 4", value: 4 },
          { label: "Thu: unknown", value: Number.POSITIVE_INFINITY },
          { label: "Fri: -1", value: -1 },
        ],
      }),
    );
    expect(html).toContain("height:50%");
    expect(html).toContain("height:100%");
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("Infinity");
    expect(html.match(/height:0%/gu)).toHaveLength(3);
  });
});
