// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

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

it("falls back from a blank token symbol and holds no blank part row", () => {
  const host = show(<TokenAmount value="0" symbol="   " token="0xabc" gross="   " fee="0" label="   " partLabels={{ gross: "   ", fee: "   " }} />);
  expect(host.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Exact amount");
  expect(host.textContent).toContain("0");
  expect(host.textContent).toContain("0xabc");
  const rows = [...host.querySelectorAll("dl > div")].map((row) => row.textContent);
  expect(rows).toEqual(["Fee0"]);
  const named = show(<TokenAmount value="5" symbol="USDC" token="0xabc" />);
  expect(named.textContent).toContain("USDC");
  expect(named.textContent).not.toContain("0xabc");
});
