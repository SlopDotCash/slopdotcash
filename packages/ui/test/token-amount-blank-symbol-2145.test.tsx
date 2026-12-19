// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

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

it("shows the token address when the symbol is blank and leaves out a blank part", () => {
  const host = show(
    <TokenAmount value=" 1.5 " symbol=" " token=" 0xtok " gross=" " fee=" 0.1 " label=" " partLabels={{ gross: " ", fee: " " }} />,
  );
  const group = host.querySelector('[role="group"]')!;
  expect(group.getAttribute("aria-label")).toBe("Exact amount");
  expect(group.textContent).toBe("1.5 0xtok");
  const terms = [...host.querySelectorAll("dt")].map((term) => term.textContent);
  expect(terms).toEqual(["Fee"]);
  expect(host.querySelector("dd")?.textContent).toBe("0.1");
});
