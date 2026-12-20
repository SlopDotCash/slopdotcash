// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { NetworkMark } from "../src/components/NetworkMark.tsx";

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

it("shows an unknown network by name without another network's mark", () => {
  const unknown = show(<NetworkMark network={"Polygon" as never} />);
  expect(unknown.querySelector("svg")).toBeNull();
  expect(unknown.textContent).toContain("Polygon");
  const blank = show(<NetworkMark network={"   " as never} />);
  expect(blank.querySelector("svg")).toBeNull();
  expect(blank.textContent).toContain("Unknown network");
  const known = show(<NetworkMark network="Base" />);
  expect(known.querySelector("svg")).not.toBeNull();
  expect(known.textContent).toContain("Base");
});
