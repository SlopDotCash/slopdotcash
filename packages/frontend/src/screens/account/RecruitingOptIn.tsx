// spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"; spec/backend/recruitingOptIn.md, "Recruiting opt-in starts off by default and never exposes a member's email"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Alert, Button, Field, Input, Skeleton } from "@repo/ui";
import { type FormEvent, useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type RecruitingOptInState, readRecruitingOptIn, saveRecruitingOptIn } from "./recruitingApi.vibe";
import { capCharacters } from "./recruitingText.ts";

function parseList(raw: string): ReadonlyArray<string> {
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

function RecruitingForm({
  state,
  busy,
  error,
  notice,
  onSave,
}: {
  state: RecruitingOptInState;
  busy: boolean;
  error: string;
  notice: string;
  onSave: (next: { optedIn: boolean; languages: ReadonlyArray<string>; projects: ReadonlyArray<string>; note: string }) => void;
}) {
  const [languages, setLanguages] = useState(() => state.languages.join(", "));
  const [projects, setProjects] = useState(() => state.projects.join(", "));
  const [note, setNote] = useState(() => state.note);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({ optedIn: true, languages: parseList(languages), projects: parseList(projects), note: note.trim() });
  };

  return (
    <form className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4" onSubmit={submit}>
      <p className="text-sm text-muted-foreground">
        {state.disclosure}{" "}
        <a href="/recruiting" className="text-primary underline underline-offset-4">View recruiting directory</a>
      </p>
      <p className="text-sm font-medium text-foreground">{state.optedIn ? "Status: opted in" : "Status: off"}</p>
      <Field label="Languages" className="w-full max-w-md">
        <Input value={languages} placeholder="TypeScript, Rust" onChange={(event) => setLanguages(event.target.value)} />
      </Field>
      <Field label="Projects" className="w-full max-w-md">
        <Input value={projects} placeholder="slop, vibestack" onChange={(event) => setProjects(event.target.value)} />
      </Field>
      <Field label="Short note" className="w-full max-w-md">
        <Input value={note} placeholder="Open to compiler or protocol roles" onChange={(event) => setNote(capCharacters(event.target.value, 160))} />
      </Field>
      {notice ? <p role="status" className="text-sm text-foreground">{notice}</p> : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" loading={busy}>
          {state.optedIn ? "Save recruiting profile" : "Opt in to recruiting"}
        </Button>
        {state.optedIn ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={busy}
            onClick={() => onSave({ optedIn: false, languages: parseList(languages), projects: parseList(projects), note: note.trim() })}
          >
            Turn off
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function RecruitingOptIn({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const key = `recruiting-opt-in:${githubId}`;
  const read = usePrivateOnce(runtime, key, () => readRecruitingOptIn(githubId));
  const [saved, setSaved] = useState<{ readonly forRead: RecruitingOptInState; readonly value: RecruitingOptInState } | undefined>(undefined);
  const { busy, error, notice, setNotice, act } = useAction(runtime);

  if (read.status === "running") return <Skeleton shape="lines" count={3} label="Loading recruiting settings" />;
  if (read.status === "failed") {
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  }
  const current = saved !== undefined && saved.forRead === read.value ? saved.value : read.value;
  return (
    <RecruitingForm
      key={current.updatedAt ?? "initial"}
      state={current}
      busy={busy}
      error={error}
      notice={notice}
      onSave={(next) =>
        act(saveRecruitingOptIn(next, githubId), (updated) => {
          setSaved({ forRead: read.value, value: updated });
          setNotice(updated.optedIn ? "Recruiting opt-in saved." : "Recruiting opt-in turned off.");
        })
      }
    />
  );
}
