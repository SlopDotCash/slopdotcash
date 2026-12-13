// @vitest-environment happy-dom
// spec/ui/controls.md, "A disabled or busy control refuses activation and stays named"
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { WalletChooser } from "../src/index.ts";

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

it("still offers the wallet choice when the connected address is blank", () => {
  const wallets = [{ id: "one", name: "One" }];
  for (const address of ["", "  "]) {
    const host = show(<WalletChooser legend="Choose a wallet" wallets={wallets} address={address} onConnect={() => undefined} />);
    expect(host.querySelector("button")?.textContent).toContain("Connect One");
  }
  const connected = show(<WalletChooser legend="Choose a wallet" wallets={wallets} address=" 0xabc " onConnect={() => undefined} />);
  expect(connected.textContent).toContain("0xabc");
  expect(connected.textContent).not.toContain("Connect One");
});
