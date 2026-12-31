// spec/frontend/referralSettings.md, "Ready-made messages carry the Slopbot link and say who is paid"; spec/backend/payoutHolds.md, "A held person sees only that the payout is on hold and whom to write to"; spec/settlement/slopDistribution.md, "A member's row says computed, claimable or claimed, and never claimable before live"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "Payouts shows only the signed-in account's allocation row, and a failed read is unavailable, never absent"; spec/settlement/publicRecords.md, "Disclosed direct transfers are paged and never counted as vault payments"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
import type { AccountPayment, PaymentsAccount } from "@repo/settlement/client";
import { Alert, Button, DataState, PageHeader, Skeleton } from "@repo/ui";
import { Wallet } from "lucide-react";
import type { ReactNode } from "react";
import type { PageProps } from "../../app/pages.ts";
import { PageShell } from "../../app/PageShell.tsx";
import { AutomaticPayouts } from "../account/AutomaticPayouts.tsx";
import { DistributionClaims } from "./DistributionClaims.tsx";
import { ReferralClaims } from "./ReferralClaims.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { ReferralShare } from "../../referrals/index.ts";
import type { AccessLost } from "../../wallets/core/binding.vibe";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { payoutMessages } from "../../flows/account/payouts.vibe";
import { transactionUrl } from "../../kernels/explorers.ts";
import { ContributorAllocationRow } from "./ContributorAllocationRow.tsx";
import { useFeed } from "./feed.ts";
import { netAmountProps } from "./PayoutAmount.tsx";
import { PayoutConsent } from "./PayoutConsent.tsx";
import { allocationOf, followPayouts, type PayoutsShown } from "./payoutDesk.vibe";
import { PayoutRow } from "./PayoutRow.tsx";
import { awardStatus, formatCycleMonth, paymentRowStatus, receivedStatus } from "./status.ts";

export type PayoutsViewProps = {
  loading: boolean;
  signedOut: boolean;
  loginHref: string;
  problem?: string;
  account?: PaymentsAccount;
  onRetry: () => void;
  consent?: (payment: AccountPayment) => ReactNode;
  allocation?: ReactNode;
  automaticPayouts?: ReactNode;
};

function AwardsAndPayments({ account, consent }: { account: PaymentsAccount; consent?: PayoutsViewProps["consent"] }) {
  return (
    <section aria-labelledby="payouts-payments" className="flex flex-col gap-2">
      <h2 id="payouts-payments" className="text-xl font-semibold text-foreground">
        Awards and payments
      </h2>
      {account.payments.length === 0 && account.monthlyAwards.length === 0 ? (
        <p className="text-muted-foreground">No awards yet</p>
      ) : (
        <ul aria-labelledby="payouts-payments">
          {account.monthlyAwards.map((award) => {
            const { presentation, title } = awardStatus(award);
            return (
              <PayoutRow
                key={`${award.projectId}/${award.period}`}
                chain={award.chain}
                network={award.network}
                projectId={award.projectId}
                amount={netAmountProps(award)}
                note={formatCycleMonth(award.period)}
                status={presentation}
                statusTitle={title}
              />
            );
          })}
          {account.payments.map((payment) => (
            <PayoutRow
              key={payment.id}
              chain={payment.chain}
              network={payment.network}
              projectId={payment.projectId}
              amount={netAmountProps(payment)}
              note={payment.contributionMonth ? formatCycleMonth(payment.contributionMonth) : undefined}
              {...paymentRowStatus(payment, account.wallets)}
              explorerUrl={transactionUrl(payment.network, payment.transactionId ?? payment.submittedTransactionId)}
            >
              {consent?.(payment)}
            </PayoutRow>
          ))}
        </ul>
      )}
    </section>
  );
}

function DirectTransfers({ account }: { account: PaymentsAccount }) {
  if (account.directTransfers.length === 0) return null;
  return (
    <section aria-labelledby="payouts-direct" className="flex flex-col gap-2">
      <h2 id="payouts-direct" className="text-xl font-semibold text-foreground">
        Direct transfers
      </h2>
      <ul aria-labelledby="payouts-direct">
        {account.directTransfers.map((transfer) => {
          const url = transactionUrl(transfer.network, transfer.transactionId);
          const month = formatCycleMonth(transfer.contributionMonth);
          return (
            <PayoutRow
              key={`${transfer.network}:${transfer.transactionId}`}
              chain={transfer.chain}
              network={transfer.network}
              projectId={transfer.projectId}
              amount={{ amount: transfer.amountMicro, decimals: 6, symbol: "USDC" }}
              note={url ? month : `${month} · ${transfer.transactionId}`}
              status={receivedStatus}
              explorerUrl={url}
              explorerLabel="View transfer"
            />
          );
        })}
      </ul>
    </section>
  );
}

export function PayoutsView({ loading, signedOut, loginHref, problem, account, onRetry, consent, allocation, automaticPayouts, distribution, referrals, share }: PayoutsViewProps & { distribution?: ReactNode; referrals?: ReactNode; share?: ReactNode }) {
  return (
    <PageShell width="lg" gap="6">
      <PageHeader
        title="Payouts"
        icon={<Wallet className="size-6" />}
        actions={
          <Button asChild variant="secondary" size="sm">
            <a href="/account#wallets">
              <Wallet aria-hidden className="size-4" /> Wallets
            </a>
          </Button>
        }
      />
      {loading ? <Skeleton shape="table" count={3} label="Checking your payouts" /> : null}
      {signedOut && !loading ? (
        <div>
          <Button asChild>
            <a href={loginHref}>Sign in with GitHub</a>
          </Button>
        </div>
      ) : null}
      {problem ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>}>
          <p>{problem}</p>
        </Alert>
      ) : null}
      {account ? (
        <>
          {account.onHold === true ? (
            <Alert variant="warn">
              <p>
                Your payout is on hold. Email <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
              </p>
            </Alert>
          ) : null}
          <DataState status={problem ? "Stale" : "Current"}>
            <AwardsAndPayments account={account} consent={consent} />
            {automaticPayouts}
            <DirectTransfers account={account} />
          </DataState>
          {allocation}
        </>
      ) : null}
      {share}
      {distribution}
      {referrals}
    </PageShell>
  );
}

function walletKey(account: PaymentsAccount): string {
  return account.wallets.map((wallet) => [wallet.chain, wallet.address, wallet.authorized, wallet.firstAuthorizedAt ?? ""].join(":")).join("|");
}

function AllocationSection({ runtime, account }: { runtime: PageRuntime; account: PaymentsAccount }) {
  const feed = useFeed(runtime, `allocation:${account.githubUserId}:${walletKey(account)}`, allocationOf(account));
  return <ContributorAllocationRow view={feed.failed ? { tag: "AllocationUnavailable" } : feed.value} onRetry={feed.restart} />;
}

function lostShown(lost: AccessLost): PayoutsShown {
  return lost === "signedOut" ? { read: { kind: "signedOut" }, account: undefined } : { read: { kind: "failed", message: payoutMessages.accountChanged, accountChanged: true }, account: undefined };
}

export function PayoutsPage({ runtime }: PageProps) {
  const shown = useSession(runtime);
  const actor = shown?.view.status === "signedIn" ? shown.view.session.githubId : "";
  const feed = useFeed(runtime, `payouts:${actor}`, followPayouts);
  const read = feed.value?.read;
  const account = feed.value?.account;
  const currentAccount = feed.settled && !feed.failed && read?.kind === "ready" ? read.account : undefined;
  return (
    <PayoutsView
      loading={!feed.settled}
      signedOut={read?.kind === "signedOut"}
      loginHref={shown ? loginHrefFor(shown, "/earnings") : "/login"}
      problem={read?.kind === "failed" ? read.message : feed.failed ? payoutMessages.privateUnavailable : undefined}
      account={account}
      onRetry={feed.restart}
      consent={currentAccount ? (payment) => <PayoutConsent runtime={runtime} account={currentAccount} payment={payment} onAccessLost={(lost) => feed.publish(lostShown(lost))} onRefresh={feed.restart} /> : undefined}
      automaticPayouts={currentAccount && currentAccount.githubUserId === actor && shown?.view.status === "signedIn" ? (
        <AutomaticPayouts runtime={runtime} account={currentAccount} viaGithub={shown.view.session.wallet !== true} onRefresh={feed.restart} />
      ) : undefined}
      allocation={account ? <AllocationSection runtime={runtime} account={account} /> : undefined}
      share={shown?.view.status === "signedIn" && shown.view.session.wallet !== true ? <ReferralShare runtime={runtime} /> : undefined}
      distribution={actor !== "" ? <DistributionClaims runtime={runtime} githubId={actor} /> : undefined}
      referrals={actor !== "" ? <ReferralClaims runtime={runtime} githubId={actor} /> : undefined}
    />
  );
}
