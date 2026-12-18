// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { WalletChooser } from "../src/components/WalletChooser.tsx";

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

it("shows the wallet choice when the connected address is blank", () => {
  const host = show(<WalletChooser legend="  " wallets={[{ id: "a", name: "MetaMask" }]} address="  " onConnect={() => {}} />);
  expect(host.querySelector("legend")?.textContent).toBe("Connect a wallet");
  expect(host.querySelector("button")?.textContent).toContain("Connect MetaMask");
});

it("shows what is missing when the empty stand-in is blank", () => {
  const host = show(<WalletChooser legend="Connect" wallets={[]} empty="  " onConnect={() => {}} />);
  expect(host.textContent).toContain("No wallet found. Install one, then reload.");
});

it("still shows a real connected address in place of the choice", () => {
  const host = show(<WalletChooser legend="Connect" wallets={[{ id: "a", name: "MetaMask" }]} address="0xabc" addressLabel="  " onConnect={() => {}} />);
  expect(host.textContent).toContain("0xabc");
  expect(host.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Connected wallet");
  expect(host.querySelector("fieldset")).toBeNull();
});
