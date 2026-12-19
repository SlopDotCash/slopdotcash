// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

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

it("falls back to the token when the symbol is blank", () => {
  const host = show(<TokenAmount value=" 10 " symbol=" " token=" token-address " gross=" " fee=" 1 " label=" " partLabels={{ gross: " ", fee: " Fee " }} />);
  const group = host.querySelector('[role="group"]');
  expect(group?.getAttribute("aria-label")).toBe("Exact amount");
  expect(group?.textContent).toBe("10 token-address");
  expect([...host.querySelectorAll("dl > div")].map((row) => row.textContent)).toEqual(["Fee1"]);
  const blank = show(<TokenAmount value=" " symbol="" token=" " />);
  expect(blank.querySelector('[role="group"]')?.textContent).toBe("Unknown");
});
