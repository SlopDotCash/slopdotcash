// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { RadioGroup } from "../src/components/RadioGroup.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("gives each choice a whitespace-free id its label points at, even when the value has spaces", () => {
  const host = show(
    <RadioGroup
      legend="State"
      options={[
        { value: "in review", label: "In review" },
        { value: "done", label: "Done" },
      ]}
    />,
  );
  const radios = [...host.querySelectorAll('[role="radio"]')];
  const labels = [...host.querySelectorAll("label")];
  expect(radios).toHaveLength(2);
  expect(labels).toHaveLength(2);
  for (const [index, radio] of radios.entries()) {
    expect(radio.id).not.toMatch(/\s/);
    expect(labels[index]?.htmlFor).toBe(radio.id);
  }
  expect(radios[0]?.id).not.toBe(radios[1]?.id);
});
