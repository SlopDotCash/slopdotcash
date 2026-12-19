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

it("gives same-value choices separate ids their labels point at", () => {
  const host = show(
    <RadioGroup
      legend="Wallet"
      options={[
        { value: "evm", label: "EVM wallet" },
        { value: "evm", label: "Other wallet" },
      ]}
    />,
  );
  const radios = [...host.querySelectorAll('[role="radio"]')];
  const labels = [...host.querySelectorAll("label")];
  expect(radios).toHaveLength(2);
  expect(radios[0]?.id).not.toBe(radios[1]?.id);
  expect(labels.map((label) => label.htmlFor)).toEqual(radios.map((radio) => radio.id));
});
