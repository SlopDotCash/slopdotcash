// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { PageHeader } from "../src/components/PageHeader.tsx";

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

it("shows an eyebrow and lead of zero", () => {
  const host = show(<PageHeader title="Points" eyebrow={0} lead={0} />);
  expect(host.querySelector("h1")?.textContent).toBe("Points");
  expect(host.querySelector("p")?.textContent).toBe("0");
  expect(host.textContent).toBe("0Points0");
  const blank = show(<PageHeader title="Points" eyebrow="   " lead="   " />);
  expect(blank.querySelector("p")).toBeNull();
  expect(blank.textContent).toBe("Points");
});
