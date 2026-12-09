// spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it"; spec/backend/tangledLink.md, "Unlinking stops credit for later merges only"
import { type TangledLinkOutcome, tangledLinkOutcomeParameter } from "@repo/backend/client";
import { Alert, Button, Field, Input, Skeleton } from "@repo/ui";
import { type FormEvent, useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { readTangledLink, startTangledLink, type TangledOwnLink, unlinkTangled } from "../../flows/account/tangledLink.vibe";
import { useQuery, writeQuery } from "../points/query.ts";

const returnNotices = {
  linked: "",
  taken: "That Tangled account is already linked to another Slop account.",
  cancelled: "Linking was cancelled.",
  failed: "Linking failed. Try again.",
} satisfies Readonly<Record<TangledLinkOutcome, string>>;

const noticeByOutcome = new Map<string, string>(Object.entries(returnNotices));

function returnedNotice(params: URLSearchParams): string {
  const raw = params.get(tangledLinkOutcomeParameter);
  if (raw === null) return "";
  return noticeByOutcome.get(raw) ?? returnNotices.failed;
}

function clearReturn(): void {
  writeQuery({ [tangledLinkOutcomeParameter]: "" });
}

function Linked({ link, busy, onUnlink }: { link: TangledOwnLink; busy: boolean; onUnlink: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-foreground">
        Linked as <span className="font-medium">@{link.handle}</span>
      </p>
      <Button variant="outline" size="sm" loading={busy} onClick={onUnlink}>
        Unlink
      </Button>
    </div>
  );
}

function LinkForm({ busy, onLink }: { busy: boolean; onLink: (handle: string) => void }) {
  const [handle, setHandle] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onLink(handle);
  };
  return (
    <form className="flex flex-col items-start gap-3" onSubmit={submit}>
      <Field label="Your Tangled handle" className="w-full max-w-md">
        <Input value={handle} placeholder="alice.tngl.sh" autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(event) => setHandle(event.target.value)} />
      </Field>
      <Button type="submit" size="sm" loading={busy} className="max-w-full whitespace-normal">
        Link Tangled account
      </Button>
    </form>
  );
}

export function TangledLink({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const key = `tangled-link:${githubId}`;
  const read = usePrivateOnce(runtime, key, () => readTangledLink(githubId));
  const returned = returnedNotice(useQuery().params);
  const { busy, error, act } = useAction(runtime);

  const link = (handle: string) => {
    clearReturn();
    act(startTangledLink(handle), (authorizationUrl) => location.assign(authorizationUrl));
  };
  const unlink = () => {
    clearReturn();
    act(unlinkTangled(), () => retryOnce(runtime, key));
  };

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">Merged pull requests on the Tangled copies of Charter and Slop count toward that project's pool once approved. Other projects are not included yet. Linked accounts are listed publicly.</p>
      {returned ? <p role="status" className="text-sm text-foreground">{returned}</p> : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {read.status === "running" ? (
        <Skeleton shape="form" count={1} label="Loading your Tangled link" />
      ) : read.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
          {read.message}
        </Alert>
      ) : read.value === null ? (
        <LinkForm busy={busy} onLink={link} />
      ) : (
        <Linked link={read.value} busy={busy} onUnlink={unlink} />
      )}
    </div>
  );
}
