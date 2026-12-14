// spec/designSystem/index.md, "Each tone is a role that is readable as text"
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

it("reads a non-finite or negative segment count as zero", () => {
  const html = renderToString(<Meter label="Free and reserved" segments={[{ label: "Free", value: Number.NaN, tone: "Emphasis" }, { label: "Reserved", value: -5, tone: "Notice" }, { label: "Other", value: 3, tone: "Caution" }]} />);
  expect(html).toContain("Free<span");
  expect(html).not.toContain("NaN");
  expect(html).not.toContain("-5");
  expect(html).toContain("flex-grow:3");
});
