// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { Meter } from "../src/components/Meter.tsx";
import { Stepper } from "../src/components/Stepper.tsx";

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
  vi.restoreAllMocks();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("renders steps and meter segments that share a name without duplicate keys", () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

  const steps = show(<Stepper steps={["Review", "Review", "Paid"]} current={1} />);
  expect([...steps.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
    expect.stringContaining("Review"),
    expect.stringContaining("Review"),
    expect.stringContaining("Paid"),
  ]);
  expect(steps.querySelectorAll('[aria-current="step"]')).toHaveLength(1);

  const meter = show(
    <Meter
      label="Work by state"
      segments={[
        { label: "Open", value: 2, tone: "Emphasis" },
        { label: "Open", value: 3, tone: "Positive" },
      ]}
    />,
  );
  expect([...meter.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Open2", "Open3"]);

  const duplicateKeyWarnings = errors.mock.calls.filter((call) =>
    call.some((part) => typeof part === "string" && part.includes("same key")),
  );
  expect(duplicateKeyWarnings).toEqual([]);
});
