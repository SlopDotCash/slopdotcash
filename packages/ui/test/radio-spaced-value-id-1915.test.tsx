// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { RadioGroup } from "../src/components/RadioGroup.tsx";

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

it("gives a choice whose value contains spaces a valid id its label points at", () => {
  const host = show(
    <RadioGroup legend="Network" options={[{ value: "base sepolia", label: "Base Sepolia" }, { value: "solana", label: "Solana" }]} />,
  );
  const radios = [...host.querySelectorAll('[role="radio"]')];
  const labels = [...host.querySelectorAll("label")];
  expect(radios).toHaveLength(2);
  for (const [index, radio] of radios.entries()) {
    expect(radio.id).not.toMatch(/\s/);
    expect(labels[index]?.htmlFor).toBe(radio.id);
  }
});
