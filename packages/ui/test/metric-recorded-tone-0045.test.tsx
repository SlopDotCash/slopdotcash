// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Metric } from "../src/components/Metric.tsx";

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

it("shows its value in its recorded tone when its words are blank", () => {
  const recorded = show(<Metric label=" " value=" " tone={" positive " as never} icon={<span />} detail=" " />);
  expect(recorded.querySelector("dt")?.textContent).toBe("Metric");
  expect(recorded.querySelector("dd")?.textContent).toContain("—");
  expect(recorded.querySelector("dd span")?.className).toContain("text-ok");
  expect(recorded.querySelectorAll("dd")).toHaveLength(1);
  const unknown = show(<Metric label=" Merges " value={0} tone={"loud" as never} icon={<span />} detail={0} />);
  expect(unknown.querySelector("dt")?.textContent).toBe("Merges");
  expect(unknown.querySelector("dd")?.textContent).toContain("0");
  expect(unknown.querySelector("dd span")?.className).toContain("text-muted-foreground");
  expect(unknown.querySelectorAll("dd")).toHaveLength(2);
});
