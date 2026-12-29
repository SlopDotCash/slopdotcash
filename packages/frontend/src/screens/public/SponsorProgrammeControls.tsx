// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"; spec/backend/sponsorProgrammes.md, "The project owner can never withdraw or redirect a sponsor's balance"; spec/backend/sponsorProgrammes.md, "Story: Reallocate or refund unspent funds when a project falls out of rotation"
import { Alert, Button, Field, Input, Select } from "@repo/ui";
import { ArrowRightLeft, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useAction, useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useSession } from "../../app/useSession.ts";
import {
  type SponsorProgrammeDetail,
  loadEligibleSponsorProjects,
  submitCancelSponsorIntent,
  submitExecuteSponsorIntent,
  submitSponsorDeposit,
  submitSponsorIntent,
} from "../../reads/sponsorProgrammes.vibe";
import { formatMinorAsset, formatMinorInput, parseStableDisplayToMinor } from "./sponsorProgrammeAmounts.ts";

export function SponsorControlsPanel({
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
  const { programme, intents } = detail;
  const projectsRead = useOnce(runtime, "sponsor-eligible-projects", () => loadEligibleSponsorProjects());
  const depositAction = useAction(runtime);
  const intentAction = useAction(runtime);

  const [depositAmount, setDepositAmount] = useState("");
  const [depositMonth, setDepositMonth] = useState(programme.startMonth);
  const [depositTxHash, setDepositTxHash] = useState("");
  const [depositNote, setDepositNote] = useState("");
  const [depositError, setDepositError] = useState("");

  const [intentKind, setIntentKind] = useState<"reallocate" | "refund">("reallocate");
  const [intentAmount, setIntentAmount] = useState(() => formatMinorInput(programme.availableMinor));
  const [targetProjectId, setTargetProjectId] = useState("");
  const [customTargetProjectId, setCustomTargetProjectId] = useState("");
  const [intentNote, setIntentNote] = useState("");
  const [intentError, setIntentError] = useState("");

  const pendingIntent = intents.find((entry) => entry.status === "pending");
  const hasAvailable = programme.availableMinor !== "0";
  const targetChoices = projectsRead.status === "done"
    ? projectsRead.value.filter((project) => project.id !== programme.projectId && project.ownerGithubId !== programme.sponsorGithubId)
    : [];

  const submitDeposit = (event: FormEvent) => {
    event.preventDefault();
    setDepositError("");
    onNotice("");
    const amountMinor = parseStableDisplayToMinor(depositAmount);
    if (amountMinor === undefined) {
      setDepositError(`Enter a positive ${programme.asset} amount.`);
      return;
    }
    depositAction.act(
      submitSponsorDeposit(programme.id, {
        amountMinor,
        month: depositMonth.trim() === "" ? null : depositMonth.trim(),
        txHash: depositTxHash.trim() === "" ? null : depositTxHash.trim(),
        note: depositNote.trim(),
      }),
      () => {
        setDepositAmount("");
        setDepositTxHash("");
        setDepositNote("");
        onNotice("Deposit recorded.");
        onUpdated();
      },
    );
  };

  const submitIntent = (event: FormEvent) => {
    event.preventDefault();
    setIntentError("");
    onNotice("");
    const amountMinor = parseStableDisplayToMinor(intentAmount);
    if (amountMinor === undefined) {
      setIntentError(`Enter a positive ${programme.asset} amount.`);
      return;
    }
    const chosenTarget = (targetProjectId !== "" ? targetProjectId : customTargetProjectId).trim();
    if (intentKind === "reallocate" && (chosenTarget === "" || chosenTarget === programme.projectId)) {
      setIntentError("Choose another active project to receive the reallocated balance.");
      return;
    }
    intentAction.act(
      submitSponsorIntent(programme.id, {
        kind: intentKind,
        amountMinor,
        ...(intentKind === "reallocate" ? { targetProjectId: chosenTarget } : {}),
        note: intentNote.trim(),
      }),
      () => {
        setIntentNote("");
        onNotice(intentKind === "reallocate" ? "Reallocation intent recorded." : "Refund intent recorded.");
        onUpdated();
      },
    );
  };

  return (
    <section aria-labelledby="sponsor-controls-heading" className="flex flex-col gap-6 rounded-lg border border-border bg-card p-6">
      <h3 id="sponsor-controls-heading" className="text-lg font-semibold text-foreground">Sponsor controls</h3>

      <form className="flex flex-col gap-4" onSubmit={submitDeposit}>
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Plus aria-hidden className="size-4" />
          <span>Record deposit</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={`Amount (${programme.asset})`}>
            <Input value={depositAmount} disabled={depositAction.busy} placeholder="5000" required onChange={(event) => setDepositAmount(event.target.value)} />
          </Field>
          <Field label="Month (optional, YYYY-MM)">
            <Input value={depositMonth} disabled={depositAction.busy} placeholder="2026-12" onChange={(event) => setDepositMonth(event.target.value)} />
          </Field>
          <Field label="Transaction hash (optional)">
            <Input value={depositTxHash} disabled={depositAction.busy} placeholder="0x…" onChange={(event) => setDepositTxHash(event.target.value)} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <Input value={depositNote} disabled={depositAction.busy} maxLength={500} placeholder="Monthly funding tranche" onChange={(event) => setDepositNote(event.target.value)} />
        </Field>
        {depositError ? <Alert variant="destructive">{depositError}</Alert> : null}
        {depositAction.error ? <Alert variant="destructive">{depositAction.error}</Alert> : null}
        <div>
          <Button type="submit" size="sm" loading={depositAction.busy}>Record deposit</Button>
        </div>
      </form>

      <div className="flex flex-col gap-4 border-t border-border pt-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ArrowRightLeft aria-hidden className="size-4" />
          <span>Unspent sponsor balance</span>
        </div>

        {pendingIntent !== undefined ? (
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-4 text-sm">
            <p className="text-foreground">
              Pending {pendingIntent.kind}: <strong className="font-mono">{formatMinorAsset(pendingIntent.amountMinor, programme.asset)}</strong>
              {pendingIntent.targetProjectId ? <> to {pendingIntent.targetProjectId}</> : " back to sponsor"}
            </p>
            {pendingIntent.note ? <p className="text-xs text-muted-foreground">{pendingIntent.note}</p> : null}
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                size="sm"
                loading={intentAction.busy}
                onClick={() => {
                  onNotice("");
                  intentAction.act(submitExecuteSponsorIntent(programme.id, pendingIntent.id), () => {
                    onNotice("Intent executed.");
                    onUpdated();
                  });
                }}
              >
                Execute intent
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={intentAction.busy}
                onClick={() => {
                  onNotice("");
                  intentAction.act(submitCancelSponsorIntent(programme.id, pendingIntent.id), () => {
                    onNotice("Pending intent cancelled.");
                    onUpdated();
                  });
                }}
              >
                Cancel intent
              </Button>
            </div>
          </div>
        ) : programme.outOfRotation && hasAvailable ? (
          <form className="flex flex-col gap-4" onSubmit={submitIntent}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Action">
                <Select value={intentKind} disabled={intentAction.busy} onChange={(event) => setIntentKind(event.target.value as "reallocate" | "refund")}>
                  <option value="reallocate">Reallocate to another active project</option>
                  <option value="refund">Refund unspent balance</option>
                </Select>
              </Field>
              <Field label={`Amount (${programme.asset})`}>
                <Input value={intentAmount} disabled={intentAction.busy} required onChange={(event) => setIntentAmount(event.target.value)} />
              </Field>
            </div>
            {intentKind === "reallocate" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {targetChoices.length > 0 ? (
                  <Field label="Target project">
                    <Select value={targetProjectId} disabled={intentAction.busy} onChange={(event) => setTargetProjectId(event.target.value)}>
                      <option value="">Select another active project</option>
                      {targetChoices.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name} ({project.id})
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                <Field label={targetChoices.length > 0 ? "Or enter target project ID" : "Target project ID"}>
                  <Input
                    value={customTargetProjectId}
                    placeholder="other-project"
                    disabled={intentAction.busy || targetProjectId !== ""}
                    onChange={(event) => setCustomTargetProjectId(event.target.value)}
                  />
                </Field>
              </div>
            ) : null}
            <Field label="Note (optional)">
              <Input value={intentNote} disabled={intentAction.busy} maxLength={500} placeholder="Move unspent balance after out-of-rotation" onChange={(event) => setIntentNote(event.target.value)} />
            </Field>
            <div>
              <Button type="submit" size="sm" loading={intentAction.busy}>
                {intentKind === "reallocate" ? "Request reallocation" : "Request refund"}
              </Button>
            </div>
          </form>
        ) : !programme.outOfRotation ? (
          <p className="text-sm text-muted-foreground">
            Reallocation and refund unlock only if the project falls out of rotation under the backlog rule. The project owner cannot withdraw sponsor funds.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No unspent balance remains to reallocate or refund.</p>
        )}

        {intentError ? <Alert variant="destructive">{intentError}</Alert> : null}
        {intentAction.error ? <Alert variant="destructive">{intentAction.error}</Alert> : null}
        {statusNotice ? <p role="status" className="text-sm text-foreground">{statusNotice}</p> : null}
      </div>
    </section>
  );
}

export function SponsorProgrammeControls({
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
  const shown = useSession(runtime);
  const isSponsor = shown?.view.status === "signedIn" && shown.view.session.githubId === detail.programme.sponsorGithubId;
  if (!isSponsor) return null;
  const pendingId = detail.intents.find((entry) => entry.status === "pending")?.id ?? "none";
  return (
    <SponsorControlsPanel
      key={`${detail.programme.id}:${detail.programme.availableMinor}:${pendingId}`}
      runtime={runtime}
      detail={detail}
      onUpdated={onUpdated}
      statusNotice={statusNotice}
      onNotice={onNotice}
    />
  );
}
