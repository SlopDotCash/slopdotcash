import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Progress } from "../src/components/Progress.tsx";

test("a progress bar with no usable max or value does not render NaN", () => {
  // spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
  const zeroMax = renderToStaticMarkup(createElement(Progress, { "aria-label": "Upload", value: 25, max: 0 }));
  expect(zeroMax).not.toContain("NaN");
  expect(zeroMax).toContain('aria-valuemax="100"');
  expect(zeroMax).toContain("scaleX(0.25)");

  const unknown = renderToStaticMarkup(createElement(Progress, { "aria-label": "Upload", value: Number.NaN, max: 10 }));
  expect(unknown).not.toContain("NaN");
  expect(unknown).not.toContain("aria-valuenow");
});
