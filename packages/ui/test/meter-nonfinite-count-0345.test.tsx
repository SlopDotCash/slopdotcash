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

it("reads a count that is not a finite number as zero", () => {
  const host = show(
    <Meter
      label=" "
      aria-label="Stray"
      segments={[
        { label: " ", value: Number.NaN, tone: "Positive" },
        { label: " ", value: -2, tone: "Caution" },
        { label: " Done ", value: Number.POSITIVE_INFINITY, tone: "Notice" },
        { label: "Done", value: 3, tone: "Positive" },
      ]}
    />,
  );
  expect(host.querySelector("figure")?.getAttribute("aria-label")).toBe("Meter");
  expect([...host.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Part 10", "Part 20", "Done0", "Done3"]);
  expect(host.querySelector('[aria-hidden="true"]')?.children.length).toBe(1);
  const named = show(<Meter label=" Work " segments={[{ label: "Done", value: 1, tone: "Positive" }]} />);
  expect(named.querySelector("figure")?.getAttribute("aria-label")).toBe("Work");
});
