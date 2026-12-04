// spec/backend/walletSignIn.md, "A wallet session reaches only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out and the wallet sign-in switch"; spec/operations/notifications.md, "Story: Read, acknowledge and escalate private case notices"; spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"; spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { Alert, Button, DataState, PageHeader, Skeleton } from "@repo/ui";
import { ChevronLeft, ChevronRight, Inbox as InboxIcon, Settings } from "lucide-react";
import { Suspense, lazy } from "react";
import { pageShellClass } from "../../app/PageShell.tsx";
import type { PageProps } from "../../app/pages.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { SignInPanel } from "../../app/SignInPanel.tsx";
import { useAddress } from "../../app/useAddress.ts";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import type { InboxView } from "../../flows/account/inbox.vibe";
import { useView } from "../account/useView.ts";
import type { PaymentSlot } from "../security/cases/CaseDetail.tsx";
import { useMounted } from "../security/program/hooks.ts";
import { InboxEmailLink } from "./EmailLinkAction.tsx";
import { Notices } from "./InboxItem.tsx";
import { type InboxRuntime, acknowledgeNotice, inboxRuntime, loadInbox, markNotices, newerNotices, olderNotices, watchInbox } from "./runtime.vibe";

const SecurityInbox = lazy(() => import("../security/cases/SecurityInbox.tsx").then((module) => ({ default: module.SecurityInbox })));
const PointsReview = lazy(() => import("./PointsDisputes.tsx").then((module) => ({ default: module.PointsReview })));

type BodyProps = { runtime: PageRuntime; section: InboxRuntime; view: InboxView | undefined; payment?: PaymentSlot };

function NoticesLoading() {
  return <DataState status="Loading" skeleton={<Skeleton shape="list" count={4} />} />;
}

function NoticePages({ view, send }: { view: InboxView; send: (work: Parameters<InboxRuntime["runFork"]>[0]) => void }) {
  const { status, page, busy } = view;
  if (status === "loading") return <NoticesLoading />;
  if (status === "failed")
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => send(loadInbox())}>Retry</Button>}>
        {view.message}
      </Alert>
    );
  if (status !== "ready" || page === undefined) return null;
  return (
    <>
      <Notices page={page} busy={busy} onMark={(keys) => send(markNotices(keys))} onAcknowledge={(notice) => send(acknowledgeNotice(notice))} />
      {view.hasNewer || page.nextCursor !== null ? (
        <nav aria-label="Notification pages" className="flex gap-2">
          <Button variant="outline" disabled={busy || !view.hasNewer} aria-label="Newer notifications" title="Newer notifications" onClick={() => send(newerNotices())}>
            <ChevronLeft aria-hidden className="size-4" /> Newer
          </Button>
          <Button variant="outline" disabled={busy || page.nextCursor === null} aria-label="Older notifications" title="Older notifications" onClick={() => send(olderNotices())}>
            Older <ChevronRight aria-hidden className="size-4" />
          </Button>
        </nav>
      ) : null}
    </>
  );
}

function InboxBody({ runtime, section, view, payment }: BodyProps) {
  useMounted(section, loadInbox);
  const shown = useSession(runtime);
  const address = new URL(useAddress(), "https://slop.invalid");
  const send = (work: Parameters<InboxRuntime["runFork"]>[0]) => {
    section.runFork(work);
  };
  if (view === undefined || shown === undefined) return <NoticesLoading />;
  if (view.status === "signedOut") return <SignInPanel view={{ status: "signedOut" }} href={loginHrefFor(shown, `/inbox${address.search}`)} />;
  const session = shown.view.status === "signedIn" ? shown.view.session : undefined;
  const github = session !== undefined && session.wallet !== true;
  const reviewing = github && (address.searchParams.has("points") || address.searchParams.has("pointsDispute"));
  return (
    <div key={session?.githubId} className="flex flex-col gap-8">
      {reviewing && session !== undefined ? (
        <Suspense fallback={null}>
          <PointsReview key={address.search} section={section} actor={session.githubId} />
        </Suspense>
      ) : null}
      <div className="flex flex-col gap-4">
        <NoticePages view={view} send={send} />
        {view.done ? <p role="status">{view.done}</p> : null}
        {view.actionError ? <Alert variant="destructive">{view.actionError}</Alert> : null}
      </div>
      {session === undefined ? null : github ? (
        <Suspense fallback={null}>
          <SecurityInbox runtime={runtime} embedded payment={payment} />
        </Suspense>
      ) : (
        <p>You signed in with a wallet. Private reports and Points reviews need a GitHub sign-in.</p>
      )}
    </div>
  );
}

function HeaderActions({ view }: { view: InboxView | undefined }) {
  if (view?.status !== "ready" || view.page === undefined) return null;
  return (
    <>
      {view.page.unread > 0 ? (
        <span className="rounded-full bg-info/10 px-2.5 py-0.5 text-sm font-medium text-info">
          {view.page.unread}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
      <Button asChild variant="outline" size="icon">
        <a href="/account#notifications" aria-label="Email preferences" title="Email preferences">
          <Settings aria-hidden className="size-5" />
        </a>
      </Button>
    </>
  );
}

function EmailLink({ runtime }: { runtime: PageRuntime }) {
  const shown = useSession(runtime);
  return shown?.view.status === "signedIn" && shown.view.session.wallet === true ? null : <InboxEmailLink runtime={runtime} />;
}

/** `/inbox`: the signed-in member's notices, the pending email link, and the private reports and reviews that belong to them, each read on its own. */
export function InboxPage({ runtime, payment }: PageProps & { payment?: PaymentSlot }) {
  const section = inboxRuntime(runtime);
  const view = useView(section, watchInbox);
  return (
    <main className={pageShellClass("md", "8", "py-12")}>
      <PageHeader icon={<InboxIcon className="size-6" />} title="Inbox" actions={<HeaderActions view={view} />} />
      <EmailLink runtime={runtime} />
      <InboxBody runtime={runtime} section={section} view={view} payment={payment} />
    </main>
  );
}
