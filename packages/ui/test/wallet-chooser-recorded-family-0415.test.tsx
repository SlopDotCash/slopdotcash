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

it("names the missing wallet for a recorded family", () => {
  const solana = show(<WalletChooser legend="Connect" wallets={[]} onConnect={() => {}} family={" SOLANA " as never} />);
  expect(solana.textContent).toContain("No Solana wallet found");
  const unknown = show(<WalletChooser legend="Connect" wallets={[]} onConnect={() => {}} family={"polygon" as never} empty=" " />);
  expect(unknown.textContent).toContain("No wallet found");
});
