// spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"
import { Alert, Button, Skeleton } from "@repo/ui";
import { useState } from "react";
import { useAction } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useView } from "./useView.ts";
import { changeWalletSignIn, type WalletSignInState, watchWalletSignInSetting } from "./walletAccess.vibe";
export function WalletSignInSetting({ runtime }: { runtime: PageRuntime }) {
  const loaded = useView(runtime, watchWalletSignInSetting);
  const [changed, setChanged] = useState<WalletSignInState | undefined>(undefined);
  const { busy, error, act } = useAction(runtime);
  const state = changed ?? loaded;
  if (state === undefined) return <Skeleton shape="lines" count={2} label="Checking your account" />;
  if (state === null) return <Alert variant="destructive">Wallet sign-in settings could not load. Reload the page.</Alert>;
  const github = state.signedInWith === "github";
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        {state.enabled
          ? "On. A payout wallet you authorized can sign you in when GitHub cannot. A wallet session shows Payouts and Inbox and authorizes payouts; nothing else."
          : "Off. No wallet can sign you in."}
      </p>
      {!github ? <p className="text-sm text-foreground">You signed in with a wallet. Other settings need a GitHub sign-in.</p> : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {state.enabled ? (
        <Button variant="outline" size="sm" className="self-start" loading={busy} onClick={() => act(changeWalletSignIn(false), setChanged)}>
          Turn off
        </Button>
      ) : github ? (
        <Button size="sm" className="self-start" loading={busy} onClick={() => act(changeWalletSignIn(true), setChanged)}>
          Turn on
        </Button>
      ) : null}
    </div>
  );
}
