// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TransactionStatus } from "../src/components/TransactionStatus.tsx";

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

it("holds no empty row for blank actions and still shows zero actions", () => {
  const presentation = { tone: "Neutral", icon: "Clock", label: "Pending" } as const;
  const blank = show(<TransactionStatus presentation={presentation} actions="   " />);
  expect(blank.textContent).toBe("Pending");
  expect(blank.querySelectorAll("div")).toHaveLength(2);
  const zero = show(<TransactionStatus presentation={presentation} actions={0} />);
  expect(zero.textContent).toBe("Pending0");
  expect(zero.querySelectorAll("div")).toHaveLength(3);
});
