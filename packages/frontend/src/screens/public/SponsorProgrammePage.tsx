// spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"; spec/backend/sponsorProgrammes.md, "Story: Reallocate or refund unspent funds when a project falls out of rotation"
import { Alert, Button, ExternalLink, Metric, MetricGrid, PageHeader, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { HandCoins } from "lucide-react";
import { useState } from "react";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import {
  loadSponsorProgramme,
  loadSponsorProgrammes,
  type SponsorProgrammeDetail,
  type SponsorProgrammeSummary,
} from "../../reads/sponsorProgrammes.vibe";
import { Chip } from "../admin/parts.tsx";
import { formatDate } from "../projects/summary.ts";
import { formatMinorAsset } from "./sponsorProgrammeAmounts.ts";
import { SponsorProgrammeControls } from "./SponsorProgrammeControls.tsx";
import { SponsorProgrammeSetup } from "./SponsorProgrammeSetup.tsx";

const link = "text-primary underline underline-offset-4";

function safeHttps(url: string | null): string | null {
  return url !== null && /^https:\/\/[^\s"'<>]+$/u.test(url) ? url : null;
}

function statusTone(status: SponsorProgrammeSummary["status"]): "Positive" | "Neutral" | "Caution" {
  if (status === "active") return "Positive";
  if (status === "completed") return "Neutral";
  return "Caution";
}

function ProgrammeDetailView({
  runtime,
  detail,
  onUpdated,
  statusNotice,
  onNotice,
}: {
  runtime: PageRuntime;
  detail: SponsorProgrammeDetail;
  onUpdated: () => void;
  statusNotice: string;
  onNotice: (message: string) => void;
}) {
  const { programme, receipts, intents } = detail;
  const rulesHref = safeHttps(programme.rulesUrl);
  const websiteHref = safeHttps(programme.sponsorWebsite);
  return (
    <div data-ui-reveal="" className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm">
        <a href="/sponsor-programmes" className="text-muted-foreground hover:text-foreground">
          Sponsor programmes
        </a>
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold text-foreground">{programme.sponsorName}</h2>
        <Chip tone={statusTone(programme.status)}>{programme.status}</Chip>
        {programme.outOfRotation ? <Chip tone="Caution">Out of rotation</Chip> : null}
      </div>
      <MetricGrid>
        <Metric label="Deposited" value={formatMinorAsset(programme.depositedMinor, programme.asset)} />
        <Metric label="Spent" value={formatMinorAsset(programme.spentMinor, programme.asset)} />
        <Metric label="Available" value={formatMinorAsset(programme.availableMinor, programme.asset)} />
        <Metric label="Monthly budget" value={formatMinorAsset(programme.monthlyBudgetMinor, programme.asset)} />
        {programme.reallocatedMinor !== "0" ? <Metric label="Reallocated" value={formatMinorAsset(programme.reallocatedMinor, programme.asset)} /> : null}
        {programme.refundedMinor !== "0" ? <Metric label="Refunded" value={formatMinorAsset(programme.refundedMinor, programme.asset)} /> : null}
      </MetricGrid>
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-border bg-card p-4 text-sm sm:grid-cols-[minmax(11rem,auto)_minmax(0,1fr)]">
        <dt className="text-muted-foreground">Project</dt>
        <dd><a href={`/projects/${encodeURIComponent(programme.projectId)}`} className={link}>{programme.projectId}</a></dd>
        <dt className="text-muted-foreground">Sponsor</dt>
        <dd>
          {websiteHref ? <ExternalLink href={websiteHref}>{programme.sponsorName}</ExternalLink> : programme.sponsorName}
          {" "}
          <span className="text-muted-foreground">(@{programme.sponsorLogin})</span>
        </dd>
        <dt className="text-muted-foreground">Schedule</dt>
        <dd>{programme.startMonth} · {programme.months} {programme.months === 1 ? "month" : "months"}</dd>
        <dt className="text-muted-foreground">Asset and network</dt>
        <dd>{programme.asset} on {programme.network}</dd>
        <dt className="text-muted-foreground">Platform fee</dt>
        <dd>{programme.feeBasisPoints / 100}%</dd>
        <dt className="text-muted-foreground">Recorded rules</dt>
        <dd className="flex flex-col gap-1">
          {rulesHref ? <ExternalLink href={rulesHref}>{rulesHref}</ExternalLink> : <span>{programme.rulesUrl}</span>}
          <code className="break-all font-mono text-xs text-muted-foreground">{programme.rulesSha256}</code>
        </dd>
        <dt className="text-muted-foreground">Signed terms</dt>
        <dd className="flex flex-col gap-1">
          <span>
            {programme.termsVersion}
            {programme.termsAcceptedAt ? ` · ${formatDate(programme.termsAcceptedAt)}` : ""}
          </span>
          <code className="break-all font-mono text-xs text-muted-foreground">{programme.termsSha256}</code>
        </dd>
      </dl>
      <SponsorProgrammeControls runtime={runtime} detail={detail} onUpdated={onUpdated} statusNotice={statusNotice} onNotice={onNotice} />
      <section aria-labelledby="programme-receipts-title" className="flex flex-col gap-3">
        <h3 id="programme-receipts-title" className="text-lg font-semibold text-foreground">Receipts</h3>
        {receipts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No transfers or receipts recorded for this programme yet.</p>
        ) : (
          <Table label="Sponsor programme receipts">
            <TableHeader>
              <TableRow>
                <TableHead>Recorded</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((receipt) => (
                <TableRow key={receipt.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(receipt.recordedAt)}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{receipt.kind}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{receipt.month ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{formatMinorAsset(receipt.amountMinor, programme.asset)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {receipt.targetProjectId ? <>Target: <a href={`/projects/${encodeURIComponent(receipt.targetProjectId)}`} className={link}>{receipt.targetProjectId}</a> · </> : null}
                    {receipt.txHash ? <code className="font-mono">{receipt.txHash.slice(0, 12)}…</code> : null}
                    {receipt.note ? <span>{receipt.txHash ? " · " : ""}{receipt.note}</span> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      {intents.length > 0 ? (
        <section aria-labelledby="programme-intents-title" className="flex flex-col gap-3">
          <h3 id="programme-intents-title" className="text-lg font-semibold text-foreground">Unspent balance intents</h3>
          <Table label="Sponsor reallocation and refund intents">
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Note</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {intents.map((intent) => (
                <TableRow key={intent.id}>
                  <TableCell className="font-mono text-xs">{intent.kind}</TableCell>
                  <TableCell><Chip tone={intent.status === "executed" ? "Positive" : "Neutral"}>{intent.status}</Chip></TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{formatMinorAsset(intent.amountMinor, programme.asset)}</TableCell>
                  <TableCell className="text-xs">{intent.targetProjectId ?? "Sponsor refund"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{intent.note || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}
    </div>
  );
}

function ProgrammeDetail({ runtime, id }: { runtime: PageRuntime; id: string }) {
  const key = `sponsor-programme:${id}`;
  const state = useOnce(runtime, key, () => loadSponsorProgramme(id));
  const [statusNotice, setStatusNotice] = useState("");
  const [held, setHeld] = useState<{ readonly id: string; readonly detail: SponsorProgrammeDetail } | null>(null);
  if (state.status === "done" && state.value.kind === "found" && held?.detail !== state.value.detail) setHeld({ id, detail: state.value.detail });
  if (state.status === "done" && state.value.kind === "notFound" && held?.id === id) setHeld(null);
  const heldDetail = held?.id === id ? held.detail : null;
  const detail = state.status === "done" && state.value.kind === "found" ? state.value.detail : heldDetail;
  const stale = state.status !== "done" && detail !== null;
  return (
    <PageShell width="lg" gap="6">
      <PageHeader title="Sponsor programme" icon={<HandCoins aria-hidden />} />
      {stale ? (
        <Alert variant="destructive" action={state.status === "failed" ? <Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Try again</Button> : undefined}>
          {state.status === "failed" ? "This sponsor programme could not be refreshed. Showing the last loaded programme." : "Refreshing this sponsor programme. Showing the last loaded programme."}
        </Alert>
      ) : null}
      {state.status === "running" && detail === null ? (
        <Skeleton shape="table" label="Loading sponsor programme" />
      ) : state.status === "failed" && detail === null ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Try again</Button>}>
          This sponsor programme could not be loaded. Please try again shortly.
        </Alert>
      ) : state.status === "done" && state.value.kind === "notFound" ? (
        <section className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">No sponsor programme was found for that identifier.</p>
          <p className="text-sm"><a href="/sponsor-programmes" className={link}>All sponsor programmes</a></p>
        </section>
      ) : detail === null ? null : (
        <ProgrammeDetailView
          runtime={runtime}
          detail={detail}
          onUpdated={() => retryOnce(runtime, key)}
          statusNotice={statusNotice}
          onNotice={setStatusNotice}
        />
      )}
    </PageShell>
  );
}

function ProgrammeList({ runtime }: { runtime: PageRuntime }) {
  const state = useOnce(runtime, "sponsor-programmes", () => loadSponsorProgrammes());
  const [setupOpen, setSetupOpen] = useState(false);
  return (
    <PageShell width="lg" gap="6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader title="Sponsor programmes" icon={<HandCoins aria-hidden />} />
        <Button type="button" size="sm" variant={setupOpen ? "outline" : "primary"} onClick={() => setSetupOpen((open) => !open)}>
          {setupOpen ? "Close setup" : "Set up a sponsor programme"}
        </Button>
      </div>
      {setupOpen ? (
        <SponsorProgrammeSetup
          runtime={runtime}
          onCreated={() => {
            retryOnce(runtime, "sponsor-programmes");
          }}
        />
      ) : null}
      {state.status === "running" ? (
        <Skeleton shape="table" label="Loading sponsor programmes" />
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, "sponsor-programmes")}>Try again</Button>}>
          Sponsor programmes could not be loaded. Please try again shortly.
        </Alert>
      ) : state.value.programmes.length === 0 ? (
        <section aria-label="No sponsor programmes" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-6">
          <p className="text-sm leading-prose text-muted-foreground">
            No sponsor programme is recorded yet. Each programme publishes its sponsor, funded months, rules digest, and public transfer receipts here.
          </p>
          <p className="text-sm text-muted-foreground">
            <a href="/sponsors" className={link}>Fund a project</a> · <a href="/prizes" className={link}>Prizes</a> · <a href="/sponsored-pools" className={link}>Sponsored pool terms</a>
          </p>
        </section>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-4">
          <Table label="Sponsor programmes">
            <TableHeader>
              <TableRow>
                <TableHead>Sponsor</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Schedule</TableHead>
                <TableHead className="text-right">Monthly budget</TableHead>
                <TableHead className="text-right">Available</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Receipts</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.value.programmes.map((programme) => (
                <TableRow key={programme.id}>
                  <TableCell className="whitespace-nowrap font-medium">{programme.sponsorName}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <a href={`/projects/${encodeURIComponent(programme.projectId)}`} className={link}>{programme.projectId}</a>
                  </TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">{programme.startMonth} · {programme.months}m</TableCell>
                  <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{formatMinorAsset(programme.monthlyBudgetMinor, programme.asset)}</TableCell>
                  <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{formatMinorAsset(programme.availableMinor, programme.asset)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Chip tone={statusTone(programme.status)}>{programme.status}</Chip>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <a href={`/sponsor-programmes/${encodeURIComponent(programme.id)}`} className={link}>View receipts</a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </PageShell>
  );
}

export function SponsorProgrammePage({ runtime, programmeId }: { runtime: PageRuntime; programmeId?: string }) {
  if (programmeId !== undefined && programmeId !== "") return <ProgrammeDetail key={programmeId} runtime={runtime} id={programmeId} />;
  return <ProgrammeList runtime={runtime} />;
}
