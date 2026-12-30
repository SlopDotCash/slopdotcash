// spec/backend/bindingConsent.md, "EVM consent names one registered deployment, the authorized claim and an expected version"; spec/frontend/walletConsent.md, "Replacing a saved wallet needs an explicit choice"; spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
import { type Chain, isNetworkKey, NETWORKS } from "@repo/settlement/kernels/networks";
import { Address, Alert, Button, DialogTitle, NetworkMark, Status, type WalletOption } from "@repo/ui";
import { ArrowDown, ShieldCheck, Vault, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { CHAIN_NAMES, networkLabel } from "../../kernels/assetText.ts";

export type ConsentFamily = "evm" | "solana";

export type ConsentReviewProps = {
  payout: { readonly chain: Chain; readonly network: string; readonly vault: string; readonly walletAuthorization?: "automatic-v1" };
  family: ConsentFamily;
  claimAddress?: string;
  claiming?: boolean;
  wallets: ReadonlyArray<WalletOption>;
  empty?: ReactNode;
  problem: string;
  busy: boolean;
  onSign: (wallet: WalletOption) => void;
  onCancel: () => void;
};

/** @throws {never} */
function testNetwork(network: string): boolean {
  return isNetworkKey(network) && NETWORKS[network].testnet;
}

export function ConsentReview({ payout, family, claimAddress, claiming = false, wallets, empty, problem, busy, onSign, onCancel }: ConsentReviewProps) {
  const name = networkLabel(payout.network);
  const registration = payout.walletAuthorization === "automatic-v1"
    ? `Sign once to confirm this wallet on ${name}. Then choose whether to allow public reuse under Automatic payouts.`
    : "You can opt into automatic payouts separately on each network. This vault also needs a separate signature.";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <NetworkMark network={CHAIN_NAMES[payout.chain]} showName={false} role="img" aria-label={name} title={name} />
        <DialogTitle>{claiming ? "Claim award" : "Authorize payout wallet"}</DialogTitle>
        {testNetwork(payout.network) ? <Status presentation={{ tone: "Caution", icon: "Alert", label: name }} /> : null}
      </div>
      <dl className="flex flex-col gap-2">
        <div className="flex flex-col gap-1">
          <dt className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Vault aria-hidden className="size-4 shrink-0" />
            Vault
          </dt>
          <dd>
            <Address value={payout.vault} label="Vault" copyLabel="Copy vault address" />
          </dd>
        </div>
        <ArrowDown aria-hidden className="size-4 text-muted-foreground" />
        <div className="flex flex-col gap-1">
          <dt className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Wallet aria-hidden className="size-4 shrink-0" />
            Your wallet
          </dt>
          <dd>{claimAddress === undefined ? <span className="text-muted-foreground">Chosen below</span> : <Address value={claimAddress} label="Your wallet" copyLabel="Copy your wallet address" />}</dd>
        </div>
      </dl>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck aria-hidden className="size-4 shrink-0" />
        {claiming
          ? `${registration} Your payout message and signature may become public on-chain. Signing moves no funds.`
          : family === "evm" ? "No funds move" : "No funds move · no gas. Your wallet may ask you to approve twice."}
      </p>
      <div className="flex flex-col gap-2">
        {wallets.length === 0 ? empty : null}
        {wallets.map((wallet) => (
          <Button key={wallet.id} variant="secondary" disabled={busy} onClick={() => onSign(wallet)}>
            {wallet.icon ? <img src={wallet.icon} alt="" width={32} height={32} className="size-8 shrink-0" /> : <Wallet aria-hidden className="size-6" />}
            {busy ? "Confirm in your wallet…" : `Sign with ${wallet.name}`}
          </Button>
        ))}
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {problem ? <Alert variant="destructive">{problem}</Alert> : null}
    </div>
  );
}
