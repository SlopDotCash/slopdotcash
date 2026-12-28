// spec/backend/walletSignIn.md, "Story: Sign in with an authorized payout wallet when GitHub cannot vouch"
import { Button } from "@repo/ui";
import { Wallet } from "lucide-react";

export type WalletSignInOffer = { readonly id: number; readonly name: string; readonly family: "evm" | "solana" };

export type WalletSignInProps = {
  offers: ReadonlyArray<WalletSignInOffer>;
  busy: number | undefined;
  message: string;
  onSign: (offer: WalletSignInOffer) => void;
  disabled?: boolean;
};
export function WalletSignIn({ offers, busy, message, onSign, disabled }: WalletSignInProps) {
  return (
    <section aria-labelledby="wallet-sign-in" className="flex flex-col gap-3 border-t border-border pt-6" data-ui-reveal="">
      <h2 id="wallet-sign-in" className="font-semibold text-foreground">
        Can’t sign in with GitHub?
      </h2>
      <p className="text-sm text-muted-foreground">Sign in with a payout wallet you already authorized on Slop. A wallet session shows Payouts and Inbox and lets you authorize payouts; other settings need GitHub.</p>
      {offers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No browser wallet found. Open this page in a browser with the wallet you authorized.</p>
      ) : (
        offers.map((offer) => (
          <Button key={offer.id} variant="secondary" className="w-full" loading={busy === offer.id} disabled={busy !== undefined || disabled} onClick={() => onSign(offer)}>
            {busy === offer.id ? null : <Wallet aria-hidden className="size-4.5" />}
            {busy === offer.id ? "Check your wallet…" : `Sign in with ${offer.name}`}
          </Button>
        ))
      )}
      {message ? (
        <p role="status" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </section>
  );
}
