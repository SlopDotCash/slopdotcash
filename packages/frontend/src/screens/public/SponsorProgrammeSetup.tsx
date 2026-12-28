// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"; spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { Alert, Button, Checkbox, Disclosure, Field, Input, Label, Select, Textarea } from "@repo/ui";
import { FileSignature } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { useAction, useNow, useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import {
  SPONSOR_PROGRAMME_TERMS,
  type SponsorNetwork,
  type SponsorProgrammeSummary,
  hashRulesText,
  loadEligibleSponsorProjects,
  sponsorAssetForNetwork,
  submitSponsorProgramme,
} from "../../reads/sponsorProgrammes.vibe";
import { defaultStartMonth, parseStableDisplayToMinor } from "./sponsorProgrammeAmounts.ts";
import { parseProgrammeMonths } from "./sponsorProgrammeMonths.ts";
import { type ComputedRulesDigest, computedDigestStillApplies, digestAfterRulesTextEdit } from "./sponsorRulesDigest.ts";

const link = "text-primary underline underline-offset-4";
const networks: ReadonlyArray<{ readonly value: SponsorNetwork; readonly label: string }> = [
  { value: "base", label: "Base (USDC)" },
  { value: "robinhood", label: "Robinhood Chain (USDG)" },
  { value: "solana", label: "Solana (USDC)" },
  { value: "ethereum", label: "Ethereum (USDC)" },
];

function SponsorProgrammeSetupForm({
  runtime,
  onCreated,
}: {
  runtime: PageRuntime;
  onCreated: (programme: SponsorProgrammeSummary) => void;
}) {
  const shown = useSession(runtime);
  const nowMs = useNow();
  const termsBoxId = useId();
  const projectsRead = useOnce(runtime, "sponsor-eligible-projects", () => loadEligibleSponsorProjects());
  const { busy, error, notice, setNotice, act } = useAction(runtime);

  const signedIn = shown?.view.status === "signedIn" ? shown.view.session : undefined;
  const eligibleProjects = projectsRead.status === "done"
    ? projectsRead.value.filter((project) => signedIn === undefined || project.ownerGithubId !== signedIn.githubId)
    : [];

  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [customProjectId, setCustomProjectId] = useState("");
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorWebsite, setSponsorWebsite] = useState("");
  const [startMonth, setStartMonth] = useState(() => defaultStartMonth(nowMs));
  const [months, setMonths] = useState("3");
  const [network, setNetwork] = useState<SponsorNetwork>("base");
  const [monthlyBudget, setMonthlyBudget] = useState("5000");
  const [rulesUrl, setRulesUrl] = useState("");
  const [rulesSha256, setRulesSha256] = useState("");
  const [rulesText, setRulesText] = useState("");
  const [computedDigest, setComputedDigest] = useState<ComputedRulesDigest | undefined>(undefined);
  const rulesTextRef = useRef("");
  const [slug, setSlug] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [createdId, setCreatedId] = useState<string | null>(null);

  const effectiveProjectId = (selectedProjectId !== "" ? selectedProjectId : customProjectId).trim();
  const asset = sponsorAssetForNetwork(network);

  const computeRulesHash = () => {
    if (rulesText.trim() === "") {
      setValidationError("Paste the rules text first to compute its SHA-256 digest.");
      return;
    }
    setValidationError("");
    const hashedText = rulesText;
    act(hashRulesText(hashedText), (digest) => {
      if (!computedDigestStillApplies(hashedText, rulesTextRef.current)) {
        setValidationError("The rules text changed while its digest was computing. Compute it again.");
        return;
      }
      setComputedDigest({ text: hashedText, digest });
      setRulesSha256(digest);
      setNotice("Computed rules SHA-256 digest.");
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setValidationError("");
    if (!termsAccepted) {
      setValidationError("Accept the sponsor programme terms before creating a programme.");
      return;
    }
    if (effectiveProjectId === "") {
      setValidationError("Choose or enter an active registered project you do not own.");
      return;
    }
    const parsedMonths = parseProgrammeMonths(months);
    if (parsedMonths === undefined) {
      setValidationError("Duration must be between 1 and 36 months.");
      return;
    }
    const budgetMinor = parseStableDisplayToMinor(monthlyBudget);
    if (budgetMinor === undefined) {
      setValidationError(`Monthly budget must be a positive ${asset} amount.`);
      return;
    }
    act(
      submitSponsorProgramme({
        ...(slug.trim() === "" ? {} : { id: slug.trim().toLowerCase() }),
        projectId: effectiveProjectId,
        sponsorName: sponsorName.trim(),
        sponsorWebsite: sponsorWebsite.trim() === "" ? null : sponsorWebsite.trim(),
        startMonth: startMonth.trim(),
        months: parsedMonths,
        monthlyBudgetMinor: budgetMinor,
        asset,
        network,
        rulesUrl: rulesUrl.trim(),
        rulesSha256: rulesSha256.trim().toLowerCase(),
        termsVersion: SPONSOR_PROGRAMME_TERMS.version,
        termsSha256: SPONSOR_PROGRAMME_TERMS.sha256,
      }),
      (answer) => {
        setCreatedId(answer.programme.id);
        setNotice(`Sponsor programme ${answer.programme.id} created with signed terms.`);
        onCreated(answer.programme);
      },
    );
  };

  return (
    <section aria-labelledby="sponsor-terms-heading" className="flex flex-col gap-5 rounded-lg border border-border bg-card p-6">
      <div className="flex items-center gap-2">
        <FileSignature aria-hidden className="size-5 text-foreground" />
        <h2 id="sponsor-terms-heading" className="text-lg font-semibold text-foreground">
          {SPONSOR_PROGRAMME_TERMS.title}
        </h2>
      </div>
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-background p-4 text-sm text-muted-foreground">
        <p className="text-xs text-muted-foreground">
          Version <code className="font-mono text-foreground">{SPONSOR_PROGRAMME_TERMS.version}</code> · Effective {SPONSOR_PROGRAMME_TERMS.effectiveDate}
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          {SPONSOR_PROGRAMME_TERMS.clauses.map((clause) => (
            <li key={clause}>{clause}</li>
          ))}
        </ol>
        <p className="pt-2 text-xs text-muted-foreground">
          Terms SHA-256: <code className="break-all font-mono text-foreground">{SPONSOR_PROGRAMME_TERMS.sha256}</code>
        </p>
      </div>

      {signedIn === undefined ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-4">
          <p className="text-sm text-muted-foreground">Sign in with GitHub to sign these terms and open a sponsor programme.</p>
          {shown !== undefined ? (
            <a href={loginHrefFor(shown, "/sponsor-programmes")} className={link}>
              Sign in with GitHub
            </a>
          ) : null}
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            {eligibleProjects.length > 0 ? (
              <Field label="Target project">
                <Select value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>
                  <option value="">Select an active project</option>
                  {eligibleProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name} ({project.id})
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field label={eligibleProjects.length > 0 ? "Or enter project ID" : "Target project ID"}>
              <Input
                value={customProjectId}
                placeholder="project-slug"
                disabled={selectedProjectId !== ""}
                onChange={(event) => setCustomProjectId(event.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sponsor name">
              <Input value={sponsorName} placeholder="Acme Foundation" required minLength={2} maxLength={120} onChange={(event) => setSponsorName(event.target.value)} />
            </Field>
            <Field label="Sponsor website (optional)">
              <Input value={sponsorWebsite} type="url" placeholder="https://acme.example" onChange={(event) => setSponsorWebsite(event.target.value)} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Start month (UTC)">
              <Input value={startMonth} placeholder="2026-12" required onChange={(event) => setStartMonth(event.target.value)} />
            </Field>
            <Field label="Months (1-36)">
              <Input value={months} type="number" min={1} max={36} required onChange={(event) => setMonths(event.target.value)} />
            </Field>
            <Field label={`Monthly budget (${asset})`}>
              <Input value={monthlyBudget} placeholder="5000" required onChange={(event) => setMonthlyBudget(event.target.value)} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Network and asset">
              <Select value={network} onChange={(event) => setNetwork(event.target.value as SponsorNetwork)}>
                {networks.map((entry) => (
                  <option key={entry.value} value={entry.value}>{entry.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Programme slug (optional)">
              <Input value={slug} placeholder="acme-alpha-q1" maxLength={64} onChange={(event) => setSlug(event.target.value)} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Rules URL (HTTPS)">
              <Input value={rulesUrl} type="url" placeholder="https://acme.example/sponsor-rules-v1.md" required onChange={(event) => setRulesUrl(event.target.value)} />
            </Field>
            <Field label="Rules SHA-256 digest">
              <Input value={rulesSha256} placeholder="64 lowercase hex characters" required minLength={64} maxLength={64} onChange={(event) => setRulesSha256(event.target.value)} />
            </Field>
          </div>

          <Disclosure summary="Compute SHA-256 from rules text">
            <div className="flex flex-col gap-3 pt-2">
              <Field label="Rules text">
                <Textarea value={rulesText} rows={4} placeholder="Paste the exact rules document to compute its SHA-256 digest" onChange={(event) => {
                  const nextText = event.target.value;
                  rulesTextRef.current = nextText;
                  setRulesText(nextText);
                  const nextDigest = digestAfterRulesTextEdit(computedDigest, rulesSha256, nextText);
                  if (nextDigest !== rulesSha256) {
                    setRulesSha256(nextDigest);
                    setNotice("");
                  }
                }} />
              </Field>
              <div>
                <Button type="button" variant="outline" size="sm" loading={busy} onClick={computeRulesHash}>
                  Compute SHA-256
                </Button>
              </div>
            </div>
          </Disclosure>

          <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-4">
            <Checkbox
              id={termsBoxId}
              checked={termsAccepted}
              onCheckedChange={(checked) => setTermsAccepted(checked === true)}
            />
            <Label htmlFor={termsBoxId} className="text-sm leading-prose text-foreground">
              I sign as @{signedIn.githubLogin} and accept {SPONSOR_PROGRAMME_TERMS.title} ({SPONSOR_PROGRAMME_TERMS.version}, digest{" "}
              <code className="font-mono text-xs">{SPONSOR_PROGRAMME_TERMS.sha256.slice(0, 12)}…</code>).
            </Label>
          </div>

          {validationError ? <Alert variant="destructive">{validationError}</Alert> : null}
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          {notice ? (
            <p role="status" className="text-sm text-foreground">
              {notice}
              {createdId ? (
                <>
                  {" "}
                  <a href={`/sponsor-programmes/${encodeURIComponent(createdId)}`} className={link}>
                    Open programme page
                  </a>
                </>
              ) : null}
            </p>
          ) : null}

          <div>
            <Button type="submit" size="sm" loading={busy} disabled={!termsAccepted}>
              Sign terms and create programme
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

export function SponsorProgrammeSetup({
  runtime,
  onCreated,
}: {
  runtime: PageRuntime;
  onCreated: (programme: SponsorProgrammeSummary) => void;
}) {
  const shown = useSession(runtime);
  const accountKey = shown?.view.status === "signedIn" ? shown.view.session.githubId : "signed-out";
  return <SponsorProgrammeSetupForm key={accountKey} runtime={runtime} onCreated={onCreated} />;
}
