// spec/backend/walletSignIn.md, "A wallet session reaches only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out and the wallet sign-in switch"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/settlement/publicRecords.md, "A member is named on the earnings board only while their own saved choice is yes and their account is open and public"; spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"; spec/contributor/agentKey.md, "Story: Connect an agent with a personal read key"; spec/backend/checkerOptIn.md, "Story: Opt in to take paid checks"; spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
import { tangledLinkReturnFragment } from "@repo/backend/client";
import { PageHeader, Skeleton } from "@repo/ui";
import { UserRound } from "lucide-react";
import type { ReactNode } from "react";
import type { PageProps } from "../../app/pages.ts";
import { PageShell } from "../../app/PageShell.tsx";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { writeClipboard } from "../../platform/navigatorClipboard.ts";
import { ReferralSection } from "../../referrals/index.ts";
import { AgentAccess } from "./AgentAccess.tsx";
import { EarningsBoardSetting } from "./EarningsBoardSetting.tsx";
import { EmailPreferences } from "./EmailPreferences.tsx";
import {
  type AccountRuntime,
  accountRuntime,
  confirmWalletChange,
  connectWallet,
  editEmail,
  cancelEmailEdit,
  keepSavedWallet,
  reloadEmail,
  reloadWallets,
  requestEmailVerification,
  toggleEmail,
  watchEmail,
  watchOffers,
  watchWallets,
} from "./runtime.vibe";
import { AutomaticPayouts } from "./AutomaticPayouts.tsx";
import { PaidChecksOptIn } from "./PaidChecksOptIn.tsx";
import { RecruitingOptIn } from "./RecruitingOptIn.tsx";
import { SavedCard } from "./SavedCard.tsx";
import { SecurityReadKey } from "./SecurityReadKey.tsx";
import { TangledLink } from "./TangledLink.tsx";
import { TraceCollection } from "./TraceCollection.tsx";
import { useView } from "./useView.ts";
import { walletPanelOpened } from "./walletPanel.vibe";
import { WalletManagement } from "./WalletManagement.tsx";
import { WalletSignInSetting } from "./WalletSignInSetting.tsx";

export const walletsAddress = "/account#wallets";
export const notificationsAddress = "/account#notifications";

export function settingsShownSignedOut(address: string): boolean {
  return new URL(address, "https://slop.invalid").hash === "#wallets";
}

function SettingsSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex flex-col gap-4">
      <h2 id={`${id}-heading`} className="text-xl font-semibold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsView({ children }: { children: ReactNode }) {
  return (
    <PageShell width="md" gap="12" className="py-12" data-ui-reveal="">
      <PageHeader title="Settings" icon={<UserRound className="size-6" />} />
      {children}
    </PageShell>
  );
}

function run(section: AccountRuntime) {
  return (work: Parameters<AccountRuntime["runFork"]>[0]) => {
    section.runFork(work);
  };
}

function Wallets({ runtime, section, signInHref, githubId }: Pick<PageProps, "runtime"> & { section: AccountRuntime; signInHref: string; githubId: string | undefined }) {
  const panel = useView(section, watchWallets) ?? walletPanelOpened;
  const offers = useView(section, watchOffers) ?? [];
  const send = run(section);
  return (
    <SettingsSection id="wallets" title="Wallets">
      <WalletManagement
        panel={panel}
        offers={offers}
        signInHref={signInHref}
        onReload={() => send(reloadWallets())}
        onConnect={(offer, family) => send(connectWallet(offer, family))}
        onConfirmChange={() => send(confirmWalletChange())}
        onKeepSaved={() => send(keepSavedWallet())}
        onCopy={writeClipboard}
      />
      {panel.account && panel.account.githubUserId === githubId && !panel.loading && !panel.loadError && !panel.busy && !panel.change ? (
        <AutomaticPayouts runtime={runtime} account={panel.account} viaGithub onRefresh={() => send(reloadWallets())} />
      ) : null}
    </SettingsSection>
  );
}

function Email({ section, signInHref, localMailHref }: { section: AccountRuntime; signInHref: string; localMailHref: string | undefined }) {
  const panel = useView(section, watchEmail);
  const send = run(section);
  return (
    <SettingsSection id="notifications" title="Email preferences">
      {panel ? (
        <EmailPreferences
          panel={panel}
          signInHref={signInHref}
          localMailHref={localMailHref}
          onToggle={(field) => send(toggleEmail(field))}
          onEdit={() => send(editEmail())}
          onCancel={() => send(cancelEmailEdit())}
          onRequest={(enrollment) => send(requestEmailVerification(enrollment))}
          onRetry={() => send(reloadEmail())}
        />
      ) : (
        <Skeleton shape="form" count={2} label="Checking your account" />
      )}
    </SettingsSection>
  );
}

export function SettingsPage({ runtime }: PageProps) {
  const shown = useSession(runtime);
  if (shown === undefined) {
    return (
      <PageShell width="md" gap="12" className="py-12" aria-busy="true">
        <span role="status" aria-label="Loading settings" className="sr-only">
          Loading settings
        </span>
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-9 w-40" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-32 w-full rounded-card" />
          <Skeleton className="h-32 w-full rounded-card" />
        </div>
      </PageShell>
    );
  }
  const section = accountRuntime(runtime);
  const member = shown.view.status === "signedIn";
  const viaWallet = member && shown.view.session.wallet === true;
  const signedIn = member && !viaWallet;
  const githubId = signedIn ? shown.view.session.githubId : undefined;
  const local = shown.deployment.localBackendOrigin;
  const walletSignIn = member ? (
    <SettingsSection id="wallet-sign-in" title="Wallet sign-in">
      <WalletSignInSetting key={shown.view.session.githubId} runtime={runtime} githubId={shown.view.session.githubId} />
    </SettingsSection>
  ) : null;
  if (viaWallet) return <SettingsView>{walletSignIn}</SettingsView>;
  return (
    <SettingsView>
      <Wallets runtime={runtime} githubId={githubId} section={section} signInHref={loginHrefFor(shown, walletsAddress)} />
      {signedIn ? <Email section={section} signInHref={loginHrefFor(shown, notificationsAddress)} localMailHref={local === undefined ? undefined : `${local}/__dev/mail`} /> : null}
      {signedIn ? <ReferralSection runtime={runtime} /> : null}
      {githubId !== undefined ? (
        <SettingsSection id="earnings-board" title="Earnings board">
          <EarningsBoardSetting key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
      {githubId !== undefined ? (
        <SavedCard
          key={`card:${githubId}`}
          runtime={runtime}
          githubId={githubId}
          section={(children) => (
            <SettingsSection id="saved-card" title="Card for Slopbot">
              {children}
            </SettingsSection>
          )}
        />
      ) : null}
      {walletSignIn}
      {githubId !== undefined ? (
        <SettingsSection id="trace-licensing" title="Collect traces">
          <TraceCollection key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
      {githubId !== undefined ? (
        <SettingsSection id="agent-access" title="Agent access">
          <AgentAccess key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
      {githubId !== undefined ? (
        <SettingsSection id="security-read-key" title="Security read key">
          <SecurityReadKey key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
      {githubId !== undefined ? (
        <SettingsSection id="recruiting" title="Recruiting">
          <RecruitingOptIn key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
      {githubId !== undefined ? (
        <SettingsSection id="paid-checks" title="Paid checks">
          <PaidChecksOptIn key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
      {githubId !== undefined ? (
        <SettingsSection id={tangledLinkReturnFragment} title="Tangled account">
          <TangledLink key={githubId} runtime={runtime} githubId={githubId} />
        </SettingsSection>
      ) : null}
    </SettingsView>
  );
}
