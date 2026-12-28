// @vitest-environment happy-dom
// spec/backend/walletSignIn.md, "Story: Sign in with an authorized payout wallet when GitHub cannot vouch"; spec/backend/accounts.md, "A web sign-in consumes one web assertion and opens a public membership"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { LoginView, type LoginViewProps } from "../src/screens/account/LoginPage.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(props: LoginViewProps) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<LoginView {...props} />);
  });
  const button = (label: string) => [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes(label));
  return { host, button, unmount: () => act(() => root.unmount()) };
}

const wallet = { offers: [{ id: 1, name: "MetaMask", family: "evm" as const }], busy: undefined, message: "", onSign: () => {} };

describe("login offers one sign-in at a time", () => {
  it("disables the wallet sign-in while a GitHub attempt is waiting", () => {
    const view = mount({ session: "signedOut", attempt: { waiting: true, message: "", closedAccount: false }, onStart: () => {}, wallet });
    expect(view.button("Sign in with MetaMask")?.disabled).toBe(true);
    view.unmount();
  });

  it("disables the GitHub sign-in while a wallet sign-in is busy", () => {
    const view = mount({ session: "signedOut", attempt: { waiting: false, message: "", closedAccount: false }, onStart: () => {}, wallet: { ...wallet, busy: 1 } });
    expect(view.button("Continue with GitHub")?.disabled).toBe(true);
    view.unmount();
  });

  it("leaves both sign-ins available while neither is in flight", () => {
    const view = mount({ session: "signedOut", attempt: { waiting: false, message: "", closedAccount: false }, onStart: () => {}, wallet });
    expect(view.button("Continue with GitHub")?.disabled).toBe(false);
    expect(view.button("Sign in with MetaMask")?.disabled).toBe(false);
    view.unmount();
  });
});
