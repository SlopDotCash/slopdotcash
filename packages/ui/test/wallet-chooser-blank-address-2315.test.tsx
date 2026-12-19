// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { WalletChooser } from "../src/components/WalletChooser.tsx";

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

it("offers same-id wallets when the connected address is blank", () => {
  const host = show(
    <WalletChooser
      legend="  "
      address="   "
      onConnect={() => {}}
      wallets={[
        { id: "injected", name: "MetaMask" },
        { id: "injected", name: " ", icon: " " },
      ]}
    />,
  );
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons).toHaveLength(2);
  expect(buttons[0]?.textContent).toContain("Connect MetaMask");
  expect(buttons[1]?.textContent).toContain("Connect wallet");
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("legend")?.textContent).toBe("Connect a wallet");
});
