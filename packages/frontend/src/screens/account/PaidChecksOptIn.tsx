// spec/backend/checkerOptIn.md, "Story: Opt in to take paid checks"; spec/backend/checkerOptIn.md, "The opt-in starts off and only its member changes it from a signed-in browser session"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Alert, Button, Checkbox, Label, Skeleton } from "@repo/ui";
import { type FormEvent, useId, useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type CheckerOptInState, checksRuntime, loadOptIn, optInKey, saveOptIn } from "../checks/checks.vibe";
import { checkKinds } from "../checks/text.ts";

function KindBox({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  const boxId = useId();
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={boxId} checked={checked} disabled={disabled} onCheckedChange={(next) => onChange(next === true)} />
      <Label htmlFor={boxId}>{label}</Label>
    </div>
  );
}

export function OptInForm({ state, busy, error, notice, onSave }: { state: CheckerOptInState; busy: boolean; error: string; notice: string; onSave: (optedIn: boolean, kinds: ReadonlyArray<string>) => void }) {
  const [kinds, setKinds] = useState<ReadonlyArray<string>>(state.kinds);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(true, kinds);
  };
  return (
    <form className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 text-sm" onSubmit={submit}>
      <p className="font-medium text-foreground">{state.optedIn ? "Status: taking paid checks" : "Status: off"}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-muted-foreground">Kinds you take</legend>
        {checkKinds.map(([id, label]) => (
          <KindBox key={id} label={label} checked={kinds.includes(id)} disabled={busy} onChange={(checked) => setKinds(checked ? [...kinds.filter((kind) => kind !== id), id] : kinds.filter((kind) => kind !== id))} />
        ))}
      </fieldset>
      <p className="text-muted-foreground">
        Only you, signed in here, can claim and deliver a check; an agent cannot. You need a Base wallet in Wallets to be paid. <a className="text-primary underline underline-offset-4" href="/checks">Human checks</a>
      </p>
      {notice ? <p role="status" className="text-foreground">{notice}</p> : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" loading={busy} disabled={kinds.length === 0}>
          {state.optedIn ? "Save kinds" : "Take paid checks"}
        </Button>
        {state.optedIn ? (
          <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => onSave(false, [])}>
            Turn off
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function PaidChecksOptIn({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const section = checksRuntime(runtime);
  const key = optInKey(githubId);
  const read = usePrivateOnce(section, key, () => loadOptIn(githubId));
  const [saved, setSaved] = useState<{ readonly forRead: CheckerOptInState; readonly value: CheckerOptInState } | undefined>(undefined);
  const { busy, error, notice, setNotice, act } = useAction(section);
  if (read.status === "running") return <Skeleton shape="lines" count={3} label="Loading paid check settings" />;
  if (read.status === "failed")
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(section, key)}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  const current = saved !== undefined && saved.forRead === read.value ? saved.value : read.value;
  return (
    <OptInForm
      key={`${current.updatedAt ?? "initial"}:${current.optedIn ? "on" : "off"}`}
      state={current}
      busy={busy}
      error={error}
      notice={notice}
      onSave={(optedIn, kinds) =>
        act(saveOptIn(githubId, optedIn, kinds), (updated) => {
          setSaved({ forRead: read.value, value: updated });
          setNotice(updated.optedIn ? "Saved. You take the kinds you chose." : "Turned off. Checks you already claimed stay yours.");
        })
      }
    />
  );
}
