// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TransactionStatus } from "../src/components/TransactionStatus.tsx";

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

it("shows neither a blank hash nor a blank explorer link", () => {
  const host = show(
    <TransactionStatus presentation={{ tone: "Neutral", icon: "Clock", label: "Pending" }} hash="   " hashLabel=" " explorerUrl=" " />,
  );
  expect(host.textContent).toContain("Pending");
  expect(host.querySelector("a")).toBeNull();
  expect(host.querySelector("button")).toBeNull();
  expect(host.querySelector('[role="group"]')).toBeNull();
});
