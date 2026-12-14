// spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import type { AccountWallet, PaymentsAccount } from "@repo/settlement/client";
import { Address, Alert, Button, Checkbox, Label, NetworkMark } from "@repo/ui";
import { useState } from "react";
import { publicReuseChecked, reuseSaveEnabled } from "../../../gen/frontend__walletConsent.ts";
import { useAction } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { CHAIN_NAMES } from "../../kernels/assetText.ts";
import { savePublicReuse } from "../../wallets/core/registration.vibe";

type AutomaticPayoutsProps = {
  runtime: PageRuntime;
  account: PaymentsAccount;
  viaGithub: boolean;
  onRefresh: () => void;
};

function NetworkChoice({ runtime, account, viaGithub, onRefresh, wallet }: AutomaticPayoutsProps & { wallet: AccountWallet }) {
  const name = CHAIN_NAMES[wallet.chain];
  const id = `public-reuse-${wallet.chain}`;
  const saved = publicReuseChecked(wallet.authorized, wallet.publicReuse === true);
  const [checked, setChecked] = useState(saved);
  const { act, busy, error } = useAction(runtime, "Could not save your choice. Refresh to check it.");
  const enabled = reuseSaveEnabled(wallet.authorized, viaGithub, saved, checked);
  return (
    <li className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center gap-2">
        <NetworkMark network={name} showName={false} size="sm" decorative />
        <strong>{name}</strong>
        <span className="text-sm text-muted-foreground">{saved ? "Saved · On" : "Saved · Off"}</span>
      </div>
      <Address value={wallet.address} label={`${name} payout address`} copyLabel={`Copy ${name} payout address`} />
      {viaGithub ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-h-11 items-center gap-2">
            <Checkbox id={id} aria-describedby="public-reuse-notice" disabled={busy} checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
            <Label htmlFor={id}>Allow public reuse on {name}</Label>
          </div>
          <Button
            size="sm"
            variant="secondary"
            aria-label={`Save ${name} choice`}
            loading={busy}
            disabled={!enabled || busy}
            onClick={() => act(savePublicReuse(account.githubUserId, wallet.claimId, checked), onRefresh)}
          >
            Save
          </Button>
        </div>
      ) : null}
      {error ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={onRefresh}>Refresh</Button>}>
          {error}
        </Alert>
      ) : null}
    </li>
  );
}

export function AutomaticPayouts(props: AutomaticPayoutsProps) {
  const confirmed = props.account.wallets.filter((wallet) => wallet.authorized);
  if (confirmed.length === 0) return null;
  return (
    <section aria-labelledby="automatic-payouts" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <h2 id="automatic-payouts" className="text-xl font-semibold text-foreground">Automatic payouts</h2>
      <div id="public-reuse-notice" className="flex flex-col gap-2 text-sm">
        <p>Allow Slop to reuse your existing wallet signature and signed enrollment message across all participating projects on a network. You won’t need to sign again for each project.</p>
        <p><strong>Your wallet address, signature and signed message become public on-chain when Slop submits them.</strong> The message includes your GitHub ID, network, claim ID and digest, challenge and expiry.</p>
        <p>Turning this off stops future reuse by Slop. Anything already published stays public permanently.</p>
      </div>
      {!props.viaGithub ? <p className="text-sm text-muted-foreground">Sign in with GitHub to change these settings.</p> : null}
      <ul className="flex flex-col gap-3">
        {confirmed.map((wallet) => (
          <NetworkChoice key={`${props.account.githubUserId}:${wallet.claimId}:${wallet.publicReuse === true}`} {...props} wallet={wallet} />
        ))}
      </ul>
    </section>
  );
}
