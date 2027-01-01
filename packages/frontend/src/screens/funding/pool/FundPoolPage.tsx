// spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"; spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"; spec/frontend/fundPool.md, "The owner sees every step, a sponsor only a deposit into an active project's vault"; spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"; spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
import { Alert, Button, Skeleton } from "@repo/ui";
import { Lock } from "lucide-react";
import { type ReactNode, useState } from "react";
import { guidanceOf, viewerOf } from "../../../../gen/frontend__fundPool.ts";
import { NotOnSlop } from "../../../app/NotOnSlop.tsx";
import type { PageProps, RegisteredPage } from "../../../app/pages.ts";
import { pageShellClass } from "../../../app/PageShell.tsx";
import type { PageRuntime, SessionShown } from "../../../app/runtime.vibe";
import { SignInPanel } from "../../../app/SignInPanel.tsx";
import { useAddress } from "../../../app/useAddress.ts";
import { loginHrefFor, useSession } from "../../../app/useSession.ts";
import { networkLabel } from "../../../kernels/assetText.ts";
import { networkPays } from "../../../kernels/payingNetworks.ts";
import { projectOf } from "../../projects/project.schema.ts";
import { useRun } from "../../setup/proposal/run.ts";
import { type CurrentRevision, currentRevision, revisionUnreadable } from "../../setup/update/actions.vibe";
import { managedOf } from "../../setup/update/revision.ts";
import { type ProjectMoved, savedRequestHeld } from "../vault/funding.vibe";
import { deploymentsOf, fundingProjectOf } from "../vault/project.schema.ts";
import { periodOf } from "../vault/savedPlans.ts";
import { usePageClock } from "./clock.ts";
import { FundPoolFrame } from "./FundPoolView.tsx";
import { OwnerPool, type OwnerPoolProps } from "./OwnerPool.tsx";
import { accessUnchecked } from "./ownerAccess.vibe";
import { poolKindOf } from "./poolKind.ts";
import { linkedMonths } from "./sponsorLink.ts";
import { SponsorPool } from "./SponsorPool.tsx";
import { closedText } from "./SponsorView.tsx";
import { useVaultAccess } from "./useVaultAccess.ts";

const link = "text-primary underline underline-offset-4";

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert
      variant="destructive"
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      }
    >
      {message}
    </Alert>
  );
}

type Pool = Omit<OwnerPoolProps, "githubId" | "loginHref">;

interface Moving {
  readonly moved: ReactNode;
  readonly onProjectMoved: (moved: ProjectMoved) => void;
  readonly onSeen: () => void;
}

function PoolFor({ shown, active, moved, onProjectMoved, onSeen, ...pool }: Pool & Moving & { shown: SessionShown; active: boolean }) {
  const { runtime, base, managed, project } = pool;
  const { view } = shown;
  const [checksSaved, setChecksSaved] = useState(false);
  const period = periodOf(usePageClock());
  const githubId = view.status === "signedIn" ? view.session.githubId : undefined;
  const { access: check, retry } = useVaultAccess(runtime, base.projectId, githubId);
  const projectHref = `/projects/${managed.manifest.slug}`;
  const address = new URL(useAddress(), "https://slop.invalid");
  const loginHref = loginHrefFor(shown, `${projectHref}/fund`);
  const framed = (children: ReactNode) => (
    <FundPoolFrame name={managed.manifest.name} projectHref={projectHref}>
      {children}
    </FundPoolFrame>
  );
  if (view.status === "checking" || (githubId !== undefined && check === undefined)) return framed(<Skeleton shape="form" count={3} label="Checking access" />);
  const deployment = deploymentsOf(project).find((candidate) => networkPays(candidate.network));
  const viewer = viewerOf(check?.kind === "Owner", active, deployment !== undefined);
  if (viewer === "FundOwner" && githubId !== undefined) return <OwnerPool key={githubId} {...pool} githubId={githubId} loginHref={loginHref} />;
  if (check?.kind === "Failed") return framed(<Retry message={check.message} onRetry={retry} />);
  const account = Number(githubId ?? 0);
  if (!checksSaved && deployment !== undefined && savedRequestHeld(project, deployment, period, account)) setChecksSaved(true);
  const sponsor = (closed?: ReactNode) =>
    deployment === undefined ? null : (
      <SponsorPool
        key={githubId ?? "signed-out"}
        runtime={runtime}
        name={managed.manifest.name}
        project={project}
        listed={pool.listed}
        deployment={deployment}
        account={account}
        linked={linkedMonths(address.search)}
        closed={closed}
        moved={moved}
        onProjectMoved={onProjectMoved}
        onSeen={onSeen}
      />
    );
  if (viewer === "FundSponsor") return sponsor();
  const closed =
    view.status !== "signedIn" ? (
      <>
        <p>{closedText}</p>
        <SignInPanel view={view} href={loginHref} purpose="Is this your project? Sign in to fund its pool." />
      </>
    ) : (
      <div role="status" className="flex items-start gap-3">
        <Lock aria-hidden className="mt-1 size-4 shrink-0" />
        <div className="flex flex-col gap-1">
          <p>{closedText}</p>
          <p>{check?.kind === "NotOwner" ? check.message : accessUnchecked}</p>
          <p className="text-muted-foreground">Ask someone with that access to open this page.</p>
        </div>
      </div>
    );
  if (checksSaved && deployment !== undefined) return sponsor(closed);
  return framed(
    <>
      {moved}
      {closed}
    </>,
  );
}

function Loaded({ runtime, base, shown, onRevision, onReload, gone, ...moving }: Moving & { gone: boolean; runtime: PageRuntime; base: CurrentRevision; shown: SessionShown; onRevision: (revision: CurrentRevision) => void; onReload: () => void }) {
  const managed = managedOf(base.revision, base.manifest);
  const project = fundingProjectOf(base.manifest);
  const listed = projectOf(base.manifest);
  const unreadable = (
    <FundPoolFrame>
      <Retry message={revisionUnreadable} onRetry={onReload} />
    </FundPoolFrame>
  );
  if (listed === undefined) return unreadable;
  const vaults = project === undefined ? [] : deploymentsOf(project);
  const unpaid = vaults.find((deployment) => !networkPays(deployment.network));
  const paying = vaults.filter((deployment) => networkPays(deployment.network)).length;
  const guidance = guidanceOf(poolKindOf(listed), paying, vaults.length - paying);
  const projectHref = `/projects/${listed.slug}`;
  if (guidance === "Guided") return managed === undefined || project === undefined ? unreadable : <PoolFor runtime={runtime} base={base} managed={managed} project={project} listed={listed} active={listed.status === "active" && !gone} shown={shown} {...moving} onRevision={onRevision} onReload={onReload} />;
  return (
    <FundPoolFrame name={listed.name} projectHref={projectHref}>
      {moving.moved}
      {guidance === "NoMonthlyPool" ? (
        <p>This project does not use a monthly pool.</p>
      ) : guidance === "UnpaidVault" ? (
        <p>
          This project's vault is on {unpaid === undefined ? "another network" : networkLabel(unpaid.network)}, and pools are not paid there. Its owner can{" "}
          <a href={`${projectHref}/manage`} className={link}>
            withdraw the money in Settings
          </a>
          .
        </p>
      ) : (
        <p>
          This project has more than one vault.{" "}
          <a href={`${projectHref}/manage`} className={link}>
            Fund each vault in Settings
          </a>
        </p>
      )}
    </FundPoolFrame>
  );
}

export const FundPoolPage: RegisteredPage = ({ runtime, route }: PageProps) => {
  const segment = route.projectId;
  const [reloads, setReloads] = useState(0);
  const [loaded, setLoaded] = useState<CurrentRevision>();
  const [moved, setMoved] = useState<ProjectMoved>();
  const shown = useSession(runtime);
  const reader = shown === undefined || shown.view.status === "checking" ? undefined : shown.view.status === "signedIn" ? shown.view.session.githubId : "";
  const read = useRun(runtime, reader === undefined ? undefined : `fund:${segment}:${reader}:${reloads}`, () => currentRevision(segment, { signedIn: reader !== undefined && reader !== "", sponsor: true }), revisionUnreadable, {
    settle: (value) => {
      if (value !== undefined) setLoaded((known) => (known !== undefined && known.projectId === value.projectId && known.revision > value.revision ? known : value));
    },
  });
  const reload = () => setReloads((count) => count + 1);
  const base = loaded ?? (read?.status === "done" ? read.value : undefined);
  if (base === undefined && read?.status === "done")
    return (
      <NotOnSlop className={pageShellClass("md", "6")}>
        {shown !== undefined && shown.view.status !== "signedIn" ? <SignInPanel view={shown.view} href={loginHrefFor(shown, `/projects/${encodeURIComponent(segment)}/fund`)} purpose="Is this your project? Sign in to fund its pool." /> : null}
      </NotOnSlop>
    );
  if (base === undefined || shown === undefined)
    return <FundPoolFrame>{read?.status === "failed" ? <Retry message={read.message} onRetry={reload} /> : <Skeleton shape="form" count={3} label="Loading project" />}</FundPoolFrame>;
  const onProjectMoved = (change: ProjectMoved) => {
    setMoved(change);
    const { manifest, revision } = change;
    if (revision !== undefined) setLoaded({ projectId: base.projectId, revision, manifest });
  };
  return (
    <Loaded
      runtime={runtime}
      base={base}
      shown={shown}
      gone={moved !== undefined && moved.revision === undefined}
      moved={moved === undefined ? null : <Alert variant="warn">{moved.message}</Alert>}
      onProjectMoved={onProjectMoved}
      onSeen={() => setMoved(undefined)}
      onRevision={setLoaded}
      onReload={reload}
    />
  );
};
