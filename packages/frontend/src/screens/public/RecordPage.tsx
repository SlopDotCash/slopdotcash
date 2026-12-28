// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"; spec/frontend/recordPages.md, "The record lists the open pools Funded this month first, then every other registered project"; spec/frontend/recordPages.md, "An unverified authority links to what it means and the step its owner takes"; spec/frontend/recordPages.md, "An archived pool that was never approved awaits the owner's close-out unless it committed nothing"
import { Alert, Button, ExternalLink, PageHeader, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { useNow } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import type { PoolRead } from "../../../gen/frontend__projections.ts";
import { archivedState, authorityExplained, authorityLabel, authorityNoteShown, poolsShown, type RegistryRow, type RegistrySection, registrySection } from "../../../gen/frontend__recordPages.ts";
import type { ListedProject } from "../home/listing.ts";
import { type PublicRecord, RECORD_DATA_PATH, type RecordCyclePool, type RecordMonth, type RecordProject } from "../../reads/record.vibe";
import { usePublicRecord } from "./usePublicRecord.ts";

const ARCHIVE = "https://github.com/SlopDotCash/slopdotcash/tree/109c7640298f9e0652eed9056e78705b776f79a6/";
const ARCHIVE_BLOB = "https://github.com/SlopDotCash/slopdotcash/blob/109c7640298f9e0652eed9056e78705b776f79a6/";
const SLOP_DECLARATION = "https://github.com/SlopDotCash/slopdotcash/blob/02f468b9888e16903c682789d2efd5ff7627b644/.github/slop-project.json";
const RECORD_REQUEST = "https://github.com/SlopDotCash/slopdotcash/issues/new";

const n = (x: number, d = 0) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (x: number) => `$${n(x, 2)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const dm = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const monthOnly = (ym: string) => monthName(ym).split(" ")[0] ?? ym;
const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const when = (iso: string) => `${new Date(iso).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const word = (k: number) => WORDS[k] ?? String(k);
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const FIXED = [
  { month: "2026-07", merged: 4165, reviews: 14, perPool: "25 in eliza" },
  { month: "2026-08", merged: 5588, reviews: 2674, perPool: "108 in eliza and 26 in asi" },
] as const;

const CHAIN_NAMES: Readonly<Record<string, string>> = {
  base: "Base",
  ethereum: "Ethereum",
  robinhood: "Robinhood Chain",
  solana: "Solana",
};

/** @throws {never} */
function dayExists(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/u.exec(iso);
  if (match === null) return true;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || day < 1 || day > daysInMonth) return false;
  return match[4] === undefined || (Number(match[4]) <= 23 && Number(match[5]) <= 59 && Number(match[6] ?? 0) <= 59);
}

export function poolState(c: RecordCyclePool, now: number): string {
  const f = new Set(c.files);
  const state = archivedState({
    settled: c.settlement !== null,
    woundUp: f.has("windup.json"),
    transfersRecorded: f.has("transactions.json"),
    scheduled: f.has("execution-plan.json"),
    approved: f.has("allocation.json") || c.approvedAt !== null,
    cap: c.capUsdc === null ? "CapUnknown" : c.capUsdc > 0 ? "CapAbove" : "CapZero",
    reviewOpen: c.reviewEndsAt !== null && dayExists(c.reviewEndsAt) && Date.parse(c.reviewEndsAt) > now,
  });
  switch (state) {
    case "ArchivedPaid":
      return `Paid ${dm(c.settlement?.settledAt ?? null)}, verified on chain`;
    case "ArchivedWoundUp":
      return "Wound up, rows held";
    case "ArchivedTransfersRecorded":
      return "Transfers recorded, awaiting verification";
    case "ArchivedScheduled":
      return "Approved, scheduled";
    case "ArchivedApproved":
      return `Approved${c.approvedAt ? ` ${dm(c.approvedAt)}` : ""}`;
    case "ArchivedInReview":
      return `Frozen ${dm(c.generatedAt)}, under review until ${dm(c.reviewEndsAt)}`;
    case "AwaitingOwnerCloseOut":
      return "Proposal never approved, awaiting the owner's close-out";
    case "ClosedNothingOwed":
      return "Closed, no funds committed, nothing due";
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

function firstProposalPool(pr: PublicRecord["proposal"]): RecordCyclePool {
  return {
    projectId: pr.projectId,
    month: pr.cycleId,
    files: ["proposal.json"],
    status: pr.status,
    generatedAt: pr.generatedAt,
    approvedAt: pr.approvedAt ?? null,
    reviewEndsAt: pr.reviewEndsAt ?? null,
    capUsdc: pr.capUsdc,
    contributors: pr.allocations,
    settlement: null,
  };
}

function monthState(pools: ReadonlyArray<RecordCyclePool>, now: number): string {
  const states = pools.map((pool) => poolState(pool, now));
  return new Set(states).size === 1 ? (states[0] ?? "") : pools.map((c, i) => `${c.projectId}: ${states[i]}`).join("; ");
}

const byContributors = (pools: ReadonlyArray<RecordCyclePool>) => [...pools].sort((a, b) => b.contributors - a.contributors);

function Cycles({ months, first, now }: { months: ReadonlyArray<RecordMonth>; first: RecordCyclePool; now: number }) {
  const rows = months.filter((m) => m.pools.length > 0 && m.counts !== null);
  const total = FIXED.length + rows.length;
  const merged = FIXED.reduce((a, f) => a + f.merged, 0) + rows.reduce((a, m) => a + (m.counts?.calendarMerged ?? 0), 0);
  const reviews = FIXED.reduce((a, f) => a + f.reviews, 0) + rows.reduce((a, m) => a + (m.counts?.calendarReviews ?? 0), 0);
  const last = rows.at(-1)?.month ?? FIXED.at(-1)?.month ?? "";
  const perPool = FIXED.slice(1)
    .map((f) => `${f.perPool} for ${monthOnly(f.month)}`)
    .concat(rows.map((m) => `${byContributors(m.pools).map((c) => `${n(c.contributors)} in ${c.projectId}`).join(" and ")} for ${monthOnly(m.month)}`));
  const overlaps = rows
    .filter((m) => m.pools.length > 1)
    .map((m) => {
      const both = m.pools.reduce((a, c) => a + c.contributors, 0) - m.uniqueContributors;
      return ` In ${monthOnly(m.month)}, ${n(both)} ${both === 1 ? "person appears" : "people appear"} in more than one pool, so the month has ${n(m.uniqueContributors)} unique contributors with a proposal row.`;
    })
    .join("");

  return (
    <section aria-labelledby="record-cycles" className="flex flex-col gap-3">
      <h2 id="record-cycles" className="text-lg font-semibold text-foreground">{cap1(word(total))} monthly cycles scored since July</h2>
      <p className="text-sm text-muted-foreground">
        Each month is frozen from the same scoring ledger into a file in the repository. Counts below come straight from those frozen files, so they do not move as the live window rolls.
      </p>
      <Table label="Monthly cycles">
        <TableHeader>
          <TableRow>
            <TableHead className="whitespace-nowrap">Month</TableHead>
            <TableHead className="whitespace-nowrap">Pools</TableHead>
            <TableHead className="text-right whitespace-nowrap">Merged PRs</TableHead>
            <TableHead className="text-right whitespace-nowrap">Accepted reviews</TableHead>
            <TableHead className="text-right whitespace-nowrap">Contributors</TableHead>
            <TableHead className="whitespace-nowrap">State</TableHead>
            <TableHead className="whitespace-nowrap">Record</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="whitespace-nowrap">July 2026</TableCell>
            <TableCell className="whitespace-nowrap">eliza</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">4,766</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">14</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">25</TableCell>
            <TableCell>Trial · {poolState(first, now)}</TableCell>
            <TableCell className="whitespace-nowrap"><ExternalLink href={`${ARCHIVE}cycles/eliza/2026-07`}>cycles/eliza/2026-07</ExternalLink></TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="whitespace-nowrap">August 2026</TableCell>
            <TableCell className="whitespace-nowrap">eliza, asi</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">5,588</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">2,674</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">108 + 26</TableCell>
            <TableCell>Sent, 72 transfers</TableCell>
            <TableCell className="whitespace-nowrap"><ExternalLink href="https://github.com/SlopDotCash/slopdotcash/tree/main/funding/preparations">funding/preparations</ExternalLink></TableCell>
          </TableRow>
          {rows.map((m) => {
            const pools = byContributors(m.pools);
            return (
              <TableRow key={m.month}>
                <TableCell className="whitespace-nowrap">{monthName(m.month)}</TableCell>
                <TableCell className="whitespace-nowrap">{pools.map((c) => c.projectId).join(", ")}</TableCell>
                <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{n(m.counts?.merged ?? 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{n(m.counts?.reviews ?? 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{pools.map((c) => n(c.contributors)).join(" + ")}</TableCell>
                <TableCell>{monthState(pools, now)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {pools.map((c, i) => (
                    <span key={c.projectId}>
                      {i > 0 ? ", " : null}
                      <ExternalLink href={`${ARCHIVE}cycles/${c.projectId}/${m.month}`}>{`${c.projectId}/${m.month}`}</ExternalLink>
                    </span>
                  ))}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">
        Counted once per calendar month (July 1 to {lastDay(last)}), the {word(total)} cycles hold <strong className="text-foreground">{n(merged)} merged pull requests</strong> and <strong className="text-foreground">{n(reviews)} accepted reviews</strong>; the table rows overlap by a few days at each boundary because every cycle scores a 35-day window. Contributors are listed per pool: {perPool.join(", ")}.{overlaps} August asi reviews are the pool&apos;s scored events minus its scored merges. Review scoring was barely live in July, which is why that row is low. A pool the archived files show without an approval awaits the owner&apos;s close-out: paid, or closed with a recorded reason. Months allocated on slop.cash are read on their cycle pages.
      </p>
    </section>
  );
}

function Money({ record }: { record: PublicRecord }) {
  const M = record.money;
  const settlements = M.settlements ?? [];
  const paidMonthList = [...new Set(M.pools.map((p) => p.month).concat(settlements.map((x) => x.month)))].sort().map(monthName);
  const paidMonths = paidMonthList.length > 2 ? `${paidMonthList[0]} to ${paidMonthList[paidMonthList.length - 1]}` : paidMonthList.join(" and ");

  return (
    <section aria-labelledby="record-money" className="flex flex-col gap-3">
      <h2 id="record-money" className="text-lg font-semibold text-foreground">Money that has reached contributors</h2>
      <p className="text-sm text-muted-foreground">
        USDC transfers on Solana mainnet, finalized on chain, for{" "}
        {settlements.length > 0 ? `${paidMonths}; August was sent directly, later months through the verified settlement flow` : "the August 2026 contribution month"}. Every signature is published in the repository and reconciled row by row against the frozen preparation for each pool.
      </p>
      <Table label="Money that has reached contributors">
        <TableHeader>
          <TableRow>
            <TableHead className="whitespace-nowrap">Pool</TableHead>
            <TableHead className="text-right whitespace-nowrap">Cap</TableHead>
            <TableHead className="text-right whitespace-nowrap">Allocated</TableHead>
            <TableHead className="text-right whitespace-nowrap">Paid</TableHead>
            <TableHead className="text-right whitespace-nowrap">Transfers</TableHead>
            <TableHead className="text-right whitespace-nowrap">Unclaimed</TableHead>
            <TableHead className="whitespace-nowrap">Sent</TableHead>
            <TableHead className="whitespace-nowrap">Record</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {M.pools.map((p) => (
            <TableRow key={`${p.projectId}-${p.month}`}>
              <TableCell className="whitespace-nowrap"><strong className="text-foreground">{p.projectId}</strong> <span className="text-xs text-muted-foreground">{p.month}</span></TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{usd(p.capUsdc)}</TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{usd(p.allocatedUsdc)}</TableCell>
              <TableCell className="text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums">{usd(p.paidUsdc)}</TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{p.transfers} of {p.rows} rows</TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{usd(p.unclaimedUsdc)} ({p.unclaimedRows})</TableCell>
              <TableCell className="whitespace-nowrap">{p.firstAt ? day(p.firstAt) : ""}</TableCell>
              <TableCell className="whitespace-nowrap">
                <ExternalLink href={`${ARCHIVE_BLOB}disclosures/${p.file || `${p.projectId}-${p.month}-direct-payments.json`}`}>JSON</ExternalLink>
                {p.exampleSignature ? (
                  <>
                    {" · "}
                    <ExternalLink href={`https://solscan.io/tx/${p.exampleSignature}`}>example tx</ExternalLink>
                  </>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
          {settlements.map((x) => (
            <TableRow key={`settled-${x.projectId}-${x.month}`}>
              <TableCell className="whitespace-nowrap"><strong className="text-foreground">{x.projectId}</strong> <span className="text-xs text-muted-foreground">{x.month}</span></TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{x.capUsdc === null ? "" : usd(x.capUsdc)}</TableCell>
              <TableCell className="text-right" />
              <TableCell className="text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums">{usd(x.paidUsdc)}</TableCell>
              <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{x.transfers}</TableCell>
              <TableCell className="text-right" />
              <TableCell className="whitespace-nowrap">{day(x.settledAt)}</TableCell>
              <TableCell className="whitespace-nowrap">
                <ExternalLink href={`${ARCHIVE}cycles/${x.projectId}/${x.month}`}>settlement</ExternalLink>{" "}
                <span className="text-xs text-ok">verified</span>
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell className="whitespace-nowrap"><strong className="text-foreground">Total</strong></TableCell>
            <TableCell />
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{usd(M.allocatedUsdc)}</TableCell>
            <TableCell className="text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums">{usd(M.paidUsdc)}</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{M.transfers}</TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{usd(M.unclaimedUsdc)}</TableCell>
            <TableCell />
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        <p>
          <strong className="text-foreground">How the August transfers were sent.</strong> The project creator signed and broadcast these transfers directly from the project&apos;s own wallet. Slop held no funds and no keys for these transfers. They went out before any month had run through Slop&apos;s own payment flow, so the repository records them as <code className="font-mono text-xs">sent-outside-verified-flow</code>, with a reconciliation that found zero unmatched transfers and no row with a registered wallet above the $2.00 minimum left unpaid.
          {settlements.length > 0 ? null : (
            <>
              {" "}Payouts now run from project vaults instead: contracts that each project&apos;s owner funds. In that flow Slop holds a fee key, an identity attester key and contract upgrade keys. The <a href="/sponsors" className="text-primary underline underline-offset-4">Fund a project page</a> says what each one can do.
            </>
          )}
        </p>
        <p>
          {usd(M.unclaimedUsdc)} of the {usd(M.allocatedUsdc)} allocated across the August pools is unclaimed. Unclaimed amounts belong to contributors who had not registered a payout wallet when the month was frozen.
          {M.platformFeeCollected ? null : " No platform fee was collected on the August pools."}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        Each month in which a project sends money from its vault to outside contributors gets its own public receipt, with every recipient and transaction: <a href="/receipts" className="text-primary underline underline-offset-4">slop.cash/receipts</a>.
      </p>
    </section>
  );
}

const AUTHORITY_NOTE = "authority-unverified";
const POOL_SECTIONS = [
  ["FundedThisMonth", "Funded this month"],
  ["OtherProjects", "Every other registered project"],
] as const satisfies ReadonlyArray<readonly [RegistrySection, string]>;

const registryRow = (p: RecordProject, current: ReadonlyMap<string, ListedProject>): RegistryRow => {
  const live = current.get(p.id);
  return {
    live: live === undefined ? { tag: "Unlisted" } : { tag: "Listed", open: live.status === "active", pool: live.funding },
    verified: p.authority === "verified",
  };
};

type Listed = { readonly project: RecordProject; readonly row: RegistryRow };

function PoolTable({ label, listed }: { label: string; listed: ReadonlyArray<Listed> }) {
  return (
    <Table label={label}>
      <TableHeader>
        <TableRow>
          <TableHead className="whitespace-nowrap">Project</TableHead>
          <TableHead className="whitespace-nowrap">Repository</TableHead>
          <TableHead className="text-right whitespace-nowrap">Monthly cap</TableHead>
          <TableHead className="whitespace-nowrap">Rail</TableHead>
          <TableHead className="whitespace-nowrap">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {listed.map(({ project: p, row }) => (
          <TableRow key={p.id}>
            <TableCell className="whitespace-nowrap"><strong className="text-foreground">{p.name}</strong></TableCell>
            <TableCell className="whitespace-nowrap">
              {p.repository ? <ExternalLink href={p.repository}>{p.repository.replace("https://github.com/", "")}</ExternalLink> : null}
            </TableCell>
            <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">
              {p.kind === "external-prize-share" ? (p.prize ? <ExternalLink href={p.prize}>external prize</ExternalLink> : "external prize") : registrySection(row) === "FundedThisMonth" ? p.capDisplay : null}
            </TableCell>
            <TableCell className="whitespace-nowrap">{p.chain ? (Object.hasOwn(CHAIN_NAMES, p.chain) ? CHAIN_NAMES[p.chain] : p.chain) : p.kind === "external-prize-share" ? "prize share" : ""}</TableCell>
            <TableCell className="whitespace-nowrap">
              {p.status}{" "}
              {authorityExplained(row) ? (
                <a href={`#${AUTHORITY_NOTE}`} className="text-xs text-primary underline underline-offset-4">{authorityLabel(row)}</a>
              ) : (
                <span className="text-xs text-muted-foreground">{authorityLabel(row)}</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Pools({ record, current, funding }: { record: PublicRecord; current: ReadonlyArray<ListedProject>; funding: PoolRead }) {
  const pr = record.proposal;
  const byId = new Map(current.map((project) => [project.id, project]));
  const listed = record.projects.map((project) => ({ project, row: registryRow(project, byId) }));
  const shownAs = poolsShown(funding);
  return (
    <section aria-labelledby="record-pools" className="flex flex-col gap-3">
      <h2 id="record-pools" className="text-lg font-semibold text-foreground">Pools</h2>
      {shownAs === "PoolsLoading" ? (
        <div role="status" aria-label="Loading this month's pool funding">
          <Skeleton shape="table" />
        </div>
      ) : (
        <>
          {shownAs === "PoolsUnread" ? <p className="text-sm text-muted-foreground">This month&apos;s vault funding could not be read, so no project is listed as funded.</p> : null}
          {POOL_SECTIONS.map(([section, label]) => {
            const shown = listed.filter(({ row }) => registrySection(row) === section);
            return shown.length === 0 ? null : (
              <div key={section} className="flex flex-col gap-2">
                <h3 className="font-semibold text-foreground">{label}</h3>
                <PoolTable label={label} listed={shown} />
              </div>
            );
          })}
        </>
      )}
      {authorityNoteShown(listed.map(({ row }) => row)) ? (
        <p id={AUTHORITY_NOTE} className="text-xs text-muted-foreground">
          <strong className="text-foreground">Authority unverified</strong> means Slop has not recorded a commit in the project&apos;s repository that names the project and its steward. Merged work still counts and monthly proposals still run; until the commit is recorded, the project&apos;s signed run receipts stay pending. If the project is yours, copy <ExternalLink href={SLOP_DECLARATION}>Slop&apos;s own</ExternalLink> <code className="font-mono text-xs">.github/slop-project.json</code> to the project&apos;s integration branch. Keep <code className="font-mono text-xs">kind</code> and <code className="font-mono text-xs">schemaVersion</code>, and set <code className="font-mono text-xs">projectId</code>, <code className="font-mono text-xs">policyRevision</code>, <code className="font-mono text-xs">repository</code> and <code className="font-mono text-xs">steward</code> to the project&apos;s own. Then <ExternalLink href={RECORD_REQUEST}>open an issue</ExternalLink> asking Slop to record it.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        First frozen proposal: <strong className="text-foreground">{pr.projectId} {pr.cycleId}</strong>, {pr.allocations} proposed allocations under a {usd(pr.capUsdc)} cap, generated {day(pr.generatedAt)}. State <code className="font-mono text-xs">{pr.status}</code>, approved {usd(pr.approvedUsdc)}. Proposed is not approved, and approved is not paid. <a href="/cycles" className="text-primary underline underline-offset-4">slop.cash/cycles</a>
      </p>
    </section>
  );
}

function Sources() {
  return (
    <section aria-labelledby="record-sources" className="flex flex-col gap-2 text-sm text-muted-foreground">
      <h2 id="record-sources" className="text-lg font-semibold text-foreground">Where the numbers come from</h2>
      <ul className="list-disc space-y-1.5 pl-5">
        <li><ExternalLink href={`${ARCHIVE}disclosures`}>disclosures/</ExternalLink> in the Slop repository: one JSON record per pool for transfers sent outside the verified flow (August 2026), each row bound to a Solana signature.</li>
        <li><ExternalLink href={`${ARCHIVE}cycles`}>cycles/</ExternalLink>: frozen proposals, their review windows, and verified settlements, as of the last repository commit that held them.</li>
        <li><a href="/api/v1/projects" className="text-primary underline underline-offset-4">slop.cash/api/v1/projects</a>: the project registry. Each change is an append-only revision.</li>
        <li><a href="/api/v1/pool-funding" className="text-primary underline underline-offset-4">slop.cash/api/v1/pool-funding</a>: this month&apos;s vault reads, read live, which decide the Funded this month table.</li>
        <li><a href="/api/v1/payments/vault-payments" className="text-primary underline underline-offset-4">slop.cash/api/v1/payments/vault-payments</a>: finalized vault payments, the source of each <a href="/receipts" className="text-primary underline underline-offset-4">receipt</a>.</li>
      </ul>
      <p className="text-xs text-muted-foreground">
        Slop rebuilds this record from these sources with every site release and publishes it as <a href={RECORD_DATA_PATH} className="text-primary underline underline-offset-4">slop.cash{RECORD_DATA_PATH}</a>.
      </p>
    </section>
  );
}

export function RecordPage({ runtime, current = [], funding = "PoolCurrent" }: { runtime: PageRuntime; current?: ReadonlyArray<ListedProject>; funding?: PoolRead }) {
  const { state, retry } = usePublicRecord(runtime);
  const now = useNow();
  return (
    <PageShell width="lg" gap="8">
      <PageHeader title="Slop Cash, by the public record." />
      <p className="text-sm text-muted-foreground">
        Built from slop.cash&apos;s own public data and the public Slop repository on GitHub with every site release. Every number links back to its source.
      </p>
      {state.status === "loading" ? (
        <div role="status" aria-label="Loading the record" className="flex flex-col gap-6">
          <Skeleton shape="metrics" count={4} />
          <Skeleton shape="table" />
        </div>
      ) : state.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={retry}>Try again</Button>}>
          The public record could not be loaded. Please try again shortly.
        </Alert>
      ) : (
        <div data-ui-reveal="" className="flex flex-col gap-8">
          <p className="text-xs text-muted-foreground">Rebuilt {when(state.value.builtAt)}</p>
          <Money record={state.value} />
          {state.value.months ? <Cycles months={state.value.months} first={firstProposalPool(state.value.proposal)} now={now} /> : null}
          <Pools record={state.value} current={current} funding={funding} />
        </div>
      )}
      <Sources />
    </PageShell>
  );
}
