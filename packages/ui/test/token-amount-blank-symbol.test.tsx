// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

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

it("shows the token address when the symbol is blank, and keeps a real symbol as given", () => {
  const token = "0x0000000000000000000000000000000000000001";
  expect(show(<TokenAmount value="1.5" symbol="   " token={token} />).textContent).toContain(token);
  expect(show(<TokenAmount value="1.5" symbol="" token={token} />).textContent).toContain(token);
  const named = show(<TokenAmount value="1.5" symbol="USDC" token={token} />);
  expect(named.textContent).toContain("USDC");
  expect(named.textContent).not.toContain(token);
});
