// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("keeps meter parts sharing a name and reads an unusable count as zero", () => {
  const host = show(
    <Meter
      label="   "
      segments={[
        { label: "Done", value: 2, tone: "Positive" },
        { label: "Done", value: Number.NaN, tone: "Caution" },
        { label: "   ", value: -3, tone: "Neutral" },
      ]}
    />,
  );
  expect(host.querySelector("figure")?.getAttribute("aria-label")).toBe("Parts of a whole");
  const rows = [...host.querySelectorAll("li")].map((row) => row.textContent);
  expect(rows).toEqual(["Done2", "Done0", "Part0"]);
});
