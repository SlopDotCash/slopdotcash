// spec/settlement/payment.md, "A destination requires the current account and wallet consent"; spec/backend/bindingConsent.md, "EVM consent names one registered deployment, the authorized claim and an expected version"; spec/settlement/bindingAuthority.md, "Payouts reopens with the current wallet authorization or finalized binding"; spec/frontend/walletConsent.md, "Replacing a saved wallet needs an explicit choice"; spec/frontend/walletConsent.md, "Posting names the expected account; a 401 asks to sign in again, and closing discards late replies"; spec/frontend/walletConsent.md, "Payouts offers Claim on a reserved vault award while its network has no confirmed wallet"; spec/frontend/walletConsent.md, "A claim connects one wallet of the award's family and never replaces a confirmed address"; spec/frontend/walletConsent.md, "A claim signs the binding only for the address confirmed on the award's network"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
import type { AccountPayment, AccountWallet, PaymentsAccount } from "@repo/settlement/client";
import { chainFamily, isNetworkKey } from "@repo/settlement/kernels/networks";
import { Button, Dialog, DialogContent, Status, type StatusProps, type WalletOption } from "@repo/ui";
import { type Effect, Exit } from "effect";
import { useRef, useState } from "react";
import type { PageRuntime } from "../../app/runtime.vibe";
import { claimOffered } from "../../../gen/frontend__walletConsent.ts";
import { type AccessLost, walletChains } from "../../wallets/core/binding.vibe";
import { Downloads } from "../account/WalletManagement.tsx";
import { ConsentReview } from "./ConsentReview.tsx";
import { useFeed } from "./feed.ts";
import { automaticWalletPresentation } from "../../../gen/frontend__projections.ts";
import { authorize, type BindingView, claimAward, claimRuntime, claimTarget, type ConsentRuntime, type ConsentServices, closeConsent, consentRuntime, openConsent, reservedPayment, watchOffers } from "./payoutDesk.vibe";

export type PayoutConsentProps = {
  runtime: PageRuntime;
  account: PaymentsAccount;
  payment: AccountPayment;
  onAccessLost: (lost: AccessLost) => void;
  onRefresh: () => void;
};

const consentFailed = "Payout consent failed. Your award stays reserved.";

export const noWalletFound = "No wallet found in this browser. To authorize, open this page in the browser where your payout wallet is installed and unlocked.";

type ConsentControlProps = PayoutConsentProps & { readonly claim: AccountWallet | undefined };

const bindingPresentation = {
  pending: { tone: "Neutral", icon: "Clock", label: "Authorized · pending" },
  finalized: { tone: "Positive", icon: "Check", label: "Wallet bound" },
  unavailable: { tone: "Negative", icon: "Alert", label: "Authorization unavailable" },
} as const satisfies Record<NonNullable<AccountPayment["bindingStatus"]>, StatusProps["presentation"]>;

function ConsentControl({ runtime, account, payment, claim, onAccessLost, onRefresh }: ConsentControlProps) {
  const actor = account.githubUserId;
  const consent: ConsentRuntime = claim ? consentRuntime(runtime, actor, claim) : claimRuntime(runtime, actor, payment.chain);
  const family = chainFamily(payment.chain);
  const offers = useFeed(consent, "offers", watchOffers).value ?? [];
  const wallets: WalletOption[] = offers.filter((offer) => offer.family === family && (family !== "solana" || payment.walletAuthorization === "automatic-v1" || offer.solanaBinding)).map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }));
  const label = claim ? "Authorize payout wallet" : "Claim award";
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");

  const settle = async <E,>(work: Effect.Effect<BindingView | "WalletRegistered", E, ConsentServices>) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const exit = await consent.runPromiseExit(work);
    setBusy(false);
    if (Exit.isFailure(exit)) {
      setProblem(consentFailed);
      return;
    }
    const next = exit.value;
    if (next === "WalletRegistered") {
      setOpen(false);
      onRefresh();
      return;
    }
    if (next.accessLost !== undefined) {
      setOpen(false);
      onAccessLost(next.accessLost);
      return;
    }
    if (next.consent.phase === "Accepted") {
      void consent.runPromiseExit(closeConsent());
      setOpen(false);
      if (family === "evm") onRefresh();
      else setNotice(next.notice);
      return;
    }
    setProblem(next.problem);
  };

  const begin = () => {
    setOpen(true);
    if (claim) void settle(openConsent(reservedPayment(payment, claim), actor));
  };
  const dismiss = () => {
    if (busy) return;
    setOpen(false);
    setProblem("");
    void consent.runPromiseExit(closeConsent());
    if (!claim) onRefresh();
  };
  const sign = (offer: number) => void settle(claim ? authorize(reservedPayment(payment, claim), actor, offer) : claimAward(payment, actor, offer));

  if (notice)
    return (
      <p role="status">
        <Status presentation={{ tone: "Neutral", icon: "Clock", label: notice }} />
      </p>
    );
  return (
    <>
      {claim && wallets.length === 0 ? (
        <p className="text-sm text-muted-foreground">{noWalletFound}</p>
      ) : (
        <Button ref={triggerRef} variant={claim ? "secondary" : "primary"} size="sm" aria-label={label} onClick={begin}>
          {claim ? "Authorize" : "Claim"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(next) => (next ? undefined : dismiss())}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <ConsentReview
            payout={payment}
            family={family}
            claimAddress={claim ? claim.address : claimTarget(payment, account.wallets)}
            claiming={!claim}
            wallets={wallets}
            empty={<Downloads family={family} />}
            problem={problem}
            busy={busy}
            onSign={(wallet) => sign(Number(wallet.id))}
            onCancel={dismiss}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PayoutConsent(props: PayoutConsentProps) {
  const { account, payment } = props;
  const claim = account.wallets.find((wallet) => wallet.chain === payment.chain && wallet.authorized);
  if (payment.vault === "" || payment.state !== "reserved" || !isNetworkKey(payment.network)) return null;
  const held = account.wallets.map((wallet) => ({ chain: walletChains[wallet.chain], address: wallet.address, confirmed: wallet.authorized }));
  if (claimOffered(walletChains[payment.chain], true, held)) return <ConsentControl key={`claim:${payment.chain}`} {...props} claim={undefined} />;
  if (!claim) return null;
  if (payment.walletAuthorization === "automatic-v1") {
    return payment.deliveryState === "needs_wallet" ? null : <Status role="status" presentation={automaticWalletPresentation(claim.publicReuse === true)} />;
  }
  if (payment.bindingStatus !== undefined) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Status role="status" presentation={bindingPresentation[payment.bindingStatus]} />
        {payment.bindingStatus === "unavailable" ? <Button variant="secondary" size="sm" aria-label="Retry wallet authorization" onClick={props.onRefresh}>Retry</Button> : null}
      </span>
    );
  }
  return <ConsentControl key={claim.claimId} {...props} claim={claim} />;
}
