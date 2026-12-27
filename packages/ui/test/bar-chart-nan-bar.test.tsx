// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { BarChart } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let host: HTMLDivElement | undefined;

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  host?.remove();
  host = undefined;
});

function heights(bars: ReadonlyArray<{ label: string; value: number }>): Array<string> {
  host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<BarChart label="Activity" bars={bars} />);
  });
  const shown = [...host.querySelectorAll("figure > div")].map((bar) => (bar as HTMLDivElement).style.height);
  act(() => {
    root.unmount();
  });
  return shown;
}

it("keeps every bar when one count is not a usable number", () => {
  expect(heights([{ label: "Mon", value: 3 }, { label: "Tue", value: Number.NaN }, { label: "Wed", value: 6 }])).toEqual(["50%", "0%", "100%"]);
  expect(heights([{ label: "Mon", value: Number.POSITIVE_INFINITY }, { label: "Tue", value: 2 }])).toEqual(["0%", "100%"]);
  expect(heights([{ label: "Mon", value: -5 }, { label: "Tue", value: 10 }])).toEqual(["0%", "100%"]);
  expect(heights([{ label: "Mon", value: 2 }, { label: "Tue", value: 4 }])).toEqual(["50%", "100%"]);
});
