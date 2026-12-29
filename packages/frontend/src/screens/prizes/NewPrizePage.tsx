// spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "A pot's repositories are all listed projects when it is created"; spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"; spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"; spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { prizeTokensOf } from "@repo/settlement/kernels/prizeTokens";
import { ANY_SPLIT_WINDOW_DAYS, minPayoutDaysOf, splitWindowDaysLimit } from "@repo/settlement/prizes/record";
import { Alert, Button, Checkbox, Field, Input, Label, PageHeader, RadioGroup, Skeleton, Textarea } from "@repo/ui";
import { useId, useState } from "react";
import { formatDateTime } from "../../app/format.ts";
import { useAction, useOnce } from "../../app/hooks.ts";
import type { PageProps } from "../../app/pages.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { networkLabel } from "../../kernels/assetText.ts";
import { findProject, listedProjects, loadRegistry, type RegistryBoot } from "../../reads/registry.vibe";
import { projectOf, type ShownProject } from "../projects/project.schema.ts";
import { projectRuntime } from "../projects/reads.vibe";
import { openPrizeNetworks, type PrizeNetwork } from "./gate.ts";
import { createPot, prizeRuntime } from "./reads.vibe";
import { nextPrizeAttempt, type PrizeAttempt } from "./requestKey.ts";
import { prizeText } from "./text.ts";

const maxRepositories = 20;
const shownMatches = 30;
const page = "/prizes/new";

function activeRepositories(boot: RegistryBoot): ReadonlyArray<string> {
  const names: string[] = [];
  for (const project of listedProjects(boot)) {
    if (project.status !== "active" || !Array.isArray(project.repositories)) continue;
    for (const repository of project.repositories as ReadonlyArray<unknown>) {
      const name = typeof repository === "object" && repository !== null && "id" in repository && typeof repository.id === "string" ? repository.id : undefined;
      if (name !== undefined && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

function eventProjectOf(boot: RegistryBoot, projectId: string | undefined): (ShownProject & Required<Pick<ShownProject, "event">>) | undefined {
  const record = projectId === undefined ? undefined : findProject(boot, projectId);
  const project = record === undefined ? undefined : projectOf(record);
  return project?.status === "active" && project.event !== undefined ? { ...project, event: project.event } : undefined;
}

const daySeconds = 86400;
const secondsOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000;

function RepositoryPicker({ names, picked, onChange }: { names: ReadonlyArray<string>; picked: ReadonlyArray<string>; onChange: (picked: ReadonlyArray<string>) => void }) {
  const id = useId();
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const matches = names.filter((name) => picked.includes(name) || (wanted !== "" && name.toLowerCase().includes(wanted))).slice(0, shownMatches);
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-medium text-foreground">Repos</legend>
      <p className="text-sm text-muted-foreground">Pick 1 to {maxRepositories} repos of active projects listed on Slop.</p>
      <Field label="Find a repo">
        <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </Field>
      <ul className="flex flex-col gap-2">
        {matches.map((name, index) => (
          <li key={name} className="flex min-h-11 items-center gap-2.5 break-all">
            <Checkbox
              id={`${id}-${index}`}
              checked={picked.includes(name)}
              disabled={!picked.includes(name) && picked.length >= maxRepositories}
              onCheckedChange={(checked) => onChange(checked === true ? [...picked, name] : picked.filter((entry) => entry !== name))}
            />
            <Label htmlFor={`${id}-${index}`}>{name}</Label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

export function NewPrize({ runtime, open, projectId, onCreated }: { runtime: PageRuntime; open: ReadonlyArray<PrizeNetwork>; projectId?: string; onCreated: (id: string) => void }) {
  const shown = useSession(runtime);
  const boot = useOnce(projectRuntime(runtime), "registry", () => loadRegistry());
  const { busy, error, act } = useAction(prizeRuntime(runtime));
  const [attempt, setAttempt] = useState<PrizeAttempt | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const [network, setNetwork] = useState<PrizeNetwork | undefined>(open[0]);
  const [tokenAddress, setTokenAddress] = useState<string | undefined>(undefined);
  const [rule, setRule] = useState<"split" | "picks">("split");
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [payoutDays, setPayoutDays] = useState(() => String(minPayoutDaysOf("split")));
  const [others, setOthers] = useState("");
  const [problem, setProblem] = useState("");
  const content = () => {
    if (shown === undefined || shown.view.status === "checking") return <Skeleton shape="form" label="Checking your session" />;
    const view = shown.view;
    if (view.status !== "signedIn")
      return (
        <p>
          <a className="text-primary underline underline-offset-4" href={loginHrefFor(shown, projectId === undefined ? page : `${page}?project=${encodeURIComponent(projectId)}`)}>Sign in to start a prize</a>
        </p>
      );
    if (open.length === 0 || network === undefined) return <p>{prizeText.closed}</p>;
    if (projectId !== undefined && boot.status === "running") return <Skeleton shape="form" label="Loading the project" />;
    const eventProject = boot.status === "done" ? eventProjectOf(boot.value, projectId) : undefined;
    const repositories = eventProject === undefined ? picked : eventProject.repositories.slice(0, maxRepositories).map((repository) => repository.id);
    const actor = view.session.githubId;
    const tokens = prizeTokensOf(network);
    const token = tokens.find((entry) => entry.address === tokenAddress) ?? tokens[0];
    const effectiveRule = eventProject === undefined ? rule : "split";
    const minPayoutDays = minPayoutDaysOf(effectiveRule);
    const chosenStart = eventProject?.event.start ?? secondsOf(start);
    const chosenEnd = eventProject?.event.deadline ?? secondsOf(end);
    const windowTooLong = eventProject === undefined && effectiveRule === "split" && Number.isFinite(chosenStart) && Number.isFinite(chosenEnd) && chosenEnd - chosenStart > splitWindowDaysLimit(chosenEnd) * daySeconds;
    const chooseRule = (value: string) => {
      const next = value === "picks" ? "picks" : "split";
      const lowest = minPayoutDaysOf(next);
      const current = Number(payoutDays);
      if (current === minPayoutDaysOf(rule) || !(current >= lowest)) setPayoutDays(String(lowest));
      setRule(next);
    };
    const submit = () => {
      const parsed = parseDecimalAmount({ text: amount.trim(), decimals: token.decimals });
      const windowStart = eventProject?.event.start ?? secondsOf(start);
      const windowEnd = eventProject?.event.deadline ?? secondsOf(end);
      if (parsed.kind === "Refused") return setProblem("Enter the amount as a positive number.");
      if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd)) return setProblem("Enter the start and end dates of the window.");
      if (repositories.length === 0) return setProblem("Pick at least one repo.");
      setProblem("");
      const payload = JSON.stringify({
        actor,
        title: title.trim(),
        description: description.trim(),
        repositories,
        network,
        rule: eventProject === undefined ? rule : "split",
        token: token.address,
        statedAmount: parsed.amount.toString(),
        windowStart,
        windowEnd,
        payoutDays: Number(payoutDays),
        excludedLogins: others.split(/[\s,]+/u).filter((login) => login !== ""),
      });
      const nextAttempt = nextPrizeAttempt(attempt, payload, () => crypto.randomUUID());
      setAttempt(nextAttempt);
      act(
        createPot(actor, {
          title: title.trim(),
          description: description.trim(),
          repositories,
          network,
          rule: eventProject === undefined ? rule : "split",
          token: token.address,
          statedAmount: parsed.amount.toString(),
          windowStart,
          windowEnd,
          payoutDays: Number(payoutDays),
          excludedLogins: others.split(/[\s,]+/u).filter((login) => login !== ""),
          requestKey: nextAttempt.key,
        }),
        (pot) => onCreated(pot.id),
      );
    };
    return (
      <form className="flex flex-col gap-5" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Field label="Title" hint="4 to 80 characters.">
          <Input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="Description" hint="What the prize is for, 20 to 2,000 characters.">
          <Textarea value={description} maxLength={2000} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        {eventProject === undefined ? null : (
          <p>
            This pool splits by merged work in {eventProject.name}&apos;s event, from {formatDateTime(new Date(eventProject.event.start * 1000).toISOString())} to {formatDateTime(new Date(eventProject.event.deadline * 1000).toISOString())}: {repositories.join(", ")}.
          </p>
        )}
        {eventProject !== undefined ? null : boot.status === "done" ? <RepositoryPicker names={activeRepositories(boot.value)} picked={picked} onChange={setPicked} /> : <Skeleton shape="form" label="Loading listed repos" />}
        <RadioGroup legend="Network" value={network} onValueChange={(value) => { setNetwork(open.find((entry) => entry === value)); setTokenAddress(undefined); }} options={open.map((entry) => ({ value: entry, label: networkLabel(entry) }))} />
        {eventProject !== undefined ? null : <RadioGroup legend="How the prize pays" value={rule} onValueChange={chooseRule} options={[{ value: "split", label: "Split by merged work" }, { value: "picks", label: "Sponsor picks winners" }]} />}
        {effectiveRule === "split" ? <p className="text-sm text-muted-foreground">The split is published after the next full data update following the last day: within about a week, or a few days after month end for a calendar month.</p> : null}
        {tokens.length > 1 ? <RadioGroup legend="Paid in" value={token.address} onValueChange={setTokenAddress} options={tokens.map((entry) => ({ value: entry.address, label: entry.stablecoin ? entry.symbol : `${entry.symbol} (project token)` }))} /> : null}
        <Field label={`Amount (${token.symbol})`} hint="At least 100.">
          <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </Field>
        {eventProject !== undefined ? null : <div className="grid gap-5 md:grid-cols-2">
          <Field label="Window starts (UTC)">
            <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
          <Field label="Window ends (UTC)">
            <Input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </Field>
        </div>}
        {windowTooLong ? <Alert variant="destructive">A split prize runs for at most {ANY_SPLIT_WINDOW_DAYS} days, or a calendar month when it ends on the 1st.</Alert> : null}
        <Field label="Payout days after the window" hint={`${minPayoutDays} to 90 days for awards before unused money can go back to you.`}>
          <Input type="number" min={minPayoutDays} max={90} value={payoutDays} onChange={(event) => setPayoutDays(event.target.value)} />
        </Field>
        <Field label="Other sponsor accounts" hint="Up to 10 GitHub logins, separated by commas. They never receive an award.">
          <Input value={others} autoComplete="off" onChange={(event) => setOthers(event.target.value)} />
        </Field>
        {problem || error ? <Alert variant="destructive">{problem || error}</Alert> : null}
        <div>
          <Button type="submit" loading={busy} disabled={windowTooLong}>Create the prize</Button>
        </div>
      </form>
    );
  };
  return (
    <PageShell width="md">
      <PageHeader title="Start a prize" />
      {content()}
    </PageShell>
  );
}

export function NewPrizePage({ runtime }: PageProps) {
  return <NewPrize runtime={runtime} open={openPrizeNetworks()} projectId={new URLSearchParams(location.search).get("project") ?? undefined} onCreated={(id) => location.assign(`/prizes/${encodeURIComponent(id)}`)} />;
}
