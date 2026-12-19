// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { isMarkedNetwork, NetworkMark } from "../src/components/NetworkMark.tsx";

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

it("wears the recorded network's own mark, and no mark for an unknown network", () => {
  const base = show(<NetworkMark network={" base " as never} />);
  expect(base.querySelector("path")?.getAttribute("fill")).toBe("#0000ff");
  expect(base.textContent).toBe("Base");
  const unknown = show(<NetworkMark network={"Polygon" as never} />);
  expect(unknown.querySelector("svg")).toBeNull();
  expect(unknown.textContent).toBe("Polygon");
  expect(isMarkedNetwork(" solana ")).toBe(true);
  expect(isMarkedNetwork("Polygon")).toBe(false);
});
