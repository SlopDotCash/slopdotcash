import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

test("a segment with no usable count reads as zero in the bar and the legend", () => {
  // spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
  const html = renderToStaticMarkup(
    createElement(Meter, {
      label: "Outcomes",
      segments: [
        { label: "merged", value: 3, tone: "Positive" as const },
        { label: "unknown", value: Number.NaN, tone: "Neutral" as const },
        { label: "unbounded", value: Number.POSITIVE_INFINITY, tone: "Caution" as const },
        { label: "negative", value: -2, tone: "Negative" as const },
      ],
    }),
  );
  expect(html).not.toContain("NaN");
  expect(html).not.toContain("Infinity");
  expect(html).not.toContain("-2");
  expect(html).toContain("flex-grow:3");
  expect(html.match(/>0</gu)).toHaveLength(3);
});
