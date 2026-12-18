// @vitest-environment happy-dom
// spec/ui/status.md, "Setup checks never look ready unless they are"
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Checklist } from "../src/index.ts";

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

it("shows no empty value slot for a check that found nothing, and keeps a zero", () => {
  const host = show(
    <Checklist
      items={[
        { id: "authority", label: "Authority", status: "SetupReady", value: false },
        { id: "slopbot", label: "Slopbot", status: "SetupChecking", value: "" },
        { id: "funding", label: "Funding", status: "SetupMissing", value: 0 },
        { id: "security", label: "Security", status: "SetupRefused", value: "slop-cash/web" },
      ]}
    />,
  );
  const rows = [...host.querySelectorAll("li")];
  const valueSlots = rows.map((row) => row.querySelector(".flex-1"));
  expect(valueSlots[0]).toBeNull();
  expect(valueSlots[1]).toBeNull();
  expect(valueSlots[2]?.textContent).toBe("0");
  expect(valueSlots[3]?.textContent).toBe("slop-cash/web");
});
