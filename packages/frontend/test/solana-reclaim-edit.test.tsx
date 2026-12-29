// @vitest-environment happy-dom
// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { SubmissionFeePaySolana } from "../src/screens/fee/SubmissionFeePaySolana.tsx";
import { feeRuntime } from "../src/screens/fee/runtime.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const address = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const reviewedDeposit = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

function registerWallet() {
  const account = Object.freeze({
    address,
    publicKey: new Uint8Array(32).fill(7),
    chains: ["solana:mainnet"] as const,
    features: ["solana:signMessage", "solana:signAndSendTransaction"] as const,
  });
  const wallet = {
    version: "1.0.0" as const,
    name: "Sol wallet",
    icon: "data:image/svg+xml,<svg/>" as const,
    chains: ["solana:mainnet"] as const,
    accounts: [] as ReadonlyArray<typeof account>,
    features: {
      "standard:connect": {
        version: "1.0.0" as const,
        connect: () => {
          wallet.accounts = [account];
          return Promise.resolve({ accounts: wallet.accounts });
        },
      },
      "standard:events": { version: "1.0.0" as const, on: () => () => undefined },
      "solana:signMessage": {
        version: "1.0.0" as const,
        signMessage: () => Promise.reject(new Error("not used")),
      },
      "solana:signAndSendTransaction": {
        version: "1.0.0" as const,
        supportedTransactionVersions: ["legacy"] as const,
        signAndSendTransaction: () => Promise.reject(new Error("not used")),
      },
    },
  };
  return getWallets().register(wallet as unknown as Wallet);
}

function setValue(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

it("editing the deposit record address cancels the reviewed reclaim plan", async () => {
  const reviewed: Array<Record<string, unknown>> = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (new URL(request.url).pathname === "/api/v1/submission-fee/solana") {
      return request.json().then((body: Record<string, unknown>) => {
        reviewed.push(body);
        return Response.json({
          plan: {
            blockhash: "4uQeVj5tqViQh7yWWGStvkEG1Zmhx6uasJtWCJziofM",
            lastValidBlockHeight: 123,
            transaction: "AQID",
            networkFeeLamports: "5000",
            deposit: reviewedDeposit,
            mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            amount: "5000000",
          },
        });
      });
    }
    return Promise.resolve(Response.json({ error: "not_found" }, { status: 404 }));
  });
  const unregister = registerWallet();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    act(() => {
      root.render(
        <SubmissionFeePaySolana
          runtime={feeRuntime()}
          subject={{ repositoryId: "123", pullNumber: 45, item: "item" }}
          way={null}
          reclaim={{
            network: "solana-mainnet",
            programId: "11111111111111111111111111111111",
            token: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            symbol: "USDC",
            decimals: 6,
            amount: "5000000",
            minimumAccepted: "5000000",
            keptTo: address,
            kind: "stable",
          }}
          defaultDepositAddress={reviewedDeposit}
          onDeposit={() => undefined}
        />,
      );
    });
    await vi.waitFor(() => expect(host.textContent).toContain("Connect Sol wallet"));
    const connect = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Connect Sol wallet"));
    act(() => {
      connect?.click();
    });
    await vi.waitFor(() => expect(host.textContent).toContain("Review reclaim"));
    const review = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Review reclaim"));
    act(() => {
      review?.click();
    });
    await vi.waitFor(() => expect(host.textContent).toContain("Confirm reclaim in Solana wallet"));
    expect(reviewed).toHaveLength(1);
    expect(reviewed[0]).toMatchObject({ step: "reclaim-review", deposit: reviewedDeposit });
    const input = host.querySelector<HTMLInputElement>('input[placeholder="Deposit record address"]');
    if (input === null) throw new Error("deposit record input missing");
    act(() => {
      setValue(input, "AnotherDepositRecordAddress1111111111111");
    });
    expect(host.textContent).not.toContain("Confirm reclaim in Solana wallet");
    expect(host.textContent).toContain("Review reclaim");
  } finally {
    await act(() => Promise.resolve(root.unmount()));
    host.remove();
    unregister();
    vi.unstubAllGlobals();
  }
});
