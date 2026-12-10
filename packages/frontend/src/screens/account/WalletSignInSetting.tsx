// spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Alert, Button, Skeleton } from "@repo/ui";
import { useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { changeWalletSignIn, readWalletSignInSetting, type WalletSignInState } from "./walletAccess.vibe";
export function WalletSignInSetting({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const key = `wallet-sign-in:${githubId}`;
  const read = usePrivateOnce(runtime, key, () => readWalletSignInSetting(githubId));
  const [changed, setChanged] = useState<{ readonly forRead: WalletSignInState; readonly value: WalletSignInState } | undefined>(undefined);
  const { busy, error, act } = useAction(runtime);
  if (read.status === "running") return <Skeleton shape="lines" count={2} label="Checking your account" />;
  if (read.status === "failed") {
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  }
  const state = changed !== undefined && changed.forRead === read.value ? changed.value : read.value;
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
        <Button variant="outline" size="sm" className="self-start" loading={busy} onClick={() => act(changeWalletSignIn(false, githubId), (value) => setChanged({ forRead: read.value, value }))}>
          Turn off
        </Button>
      ) : github ? (
        <Button size="sm" className="self-start" loading={busy} onClick={() => act(changeWalletSignIn(true, githubId), (value) => setChanged({ forRead: read.value, value }))}>
          Turn on
        </Button>
      ) : null}
    </div>
  );
}
