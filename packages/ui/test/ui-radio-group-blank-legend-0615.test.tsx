// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { RadioGroup } from "../src/components/RadioGroup.tsx";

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

it("names the group and its choices and keeps the invalid mark", () => {
  const host = show(
    <RadioGroup
      legend=" "
      error="Pick one"
      aria-invalid={false}
      aria-labelledby=" "
      options={[
        { value: "evm", label: " " },
        { value: "sol", label: " Solana " },
      ]}
    />,
  );
  const legend = host.querySelector("legend");
  expect(legend?.textContent).toBe("Choose one");
  const group = host.querySelector('[role="radiogroup"]');
  expect(group?.getAttribute("aria-labelledby")).toBe(legend?.id);
  expect(group?.getAttribute("aria-invalid")).toBe("true");
  const labels = [...host.querySelectorAll("label")].map((label) => label.textContent);
  expect(labels).toEqual(["evm", "Solana"]);
});
