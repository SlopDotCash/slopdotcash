// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("reads an unusable count as zero", () => {
  const host = show(
    <Meter
      label=" "
      segments={[
        { label: " ", value: Number.NaN, tone: " positive " as never },
        { label: "Done", value: Number.POSITIVE_INFINITY, tone: "bogus" as never },
        { label: "Done", value: -2, tone: "Caution" },
      ]}
    />,
  );
  expect(host.querySelector("figure")?.getAttribute("aria-label")).toBe("Meter");
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.textContent)).toEqual(["Segment0", "Done0", "Done0"]);
  expect(items[0]?.querySelector("span")?.className).toContain("bg-ok");
  expect(items[1]?.querySelector("span")?.className).toContain("bg-muted-foreground");
  expect(host.querySelector("[aria-hidden]")?.childElementCount).toBe(0);
});
