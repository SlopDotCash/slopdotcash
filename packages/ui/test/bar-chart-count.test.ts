import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { BarChart } from "../src/components/BarChart.tsx";

test("a bar with no usable count does not blank every other bar", () => {
  // spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
  const html = renderToStaticMarkup(
    createElement(BarChart, {
      label: "Activity, 6 in total",
      bars: [
        { label: "Mon: 2", value: 2 },
        { label: "Tue: unknown", value: Number.NaN },
        { label: "Wed: 4", value: 4 },
        { label: "Thu: unknown", value: Number.POSITIVE_INFINITY },
        { label: "Fri: unknown", value: -3 },
      ],
    }),
  );
  expect(html).not.toContain("NaN%");
  expect(html).toContain("height:50%");
  expect(html).toContain("height:100%");
  expect(html.match(/height:0%/gu)).toHaveLength(3);
});
