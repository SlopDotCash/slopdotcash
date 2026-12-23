// spec/backend/slopbotEarlyAccess.md, "Story: Ask for Slopbot early access"; spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { parseRepoInput, repoInputRule } from "@repo/backend/client";
import { Alert, Button, Input } from "@repo/ui";
import { type FormEvent, useState } from "react";
import { useAction } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useAddress } from "../../app/useAddress.ts";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { joinEarlyAccess } from "./earlyAccess.vibe";

export function SlopbotEarlyAccess({ runtime }: { runtime: PageRuntime }) {
  const shown = useSession(runtime);
  const address = useAddress();
  const base = typeof location === "undefined" ? "https://slop.cash" : location.origin;
  const [repo, setRepo] = useState(() => new URL(address, base).searchParams.get("repo") ?? "");
  const [invalid, setInvalid] = useState(false);
  const { busy, error, notice, setNotice, act } = useAction(runtime, "You could not be added. Try again.");
  const view = shown?.view;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const path = parseRepoInput(repo);
    setInvalid(path === undefined);
    if (path === undefined || shown === undefined) return;
    if (view?.status === "signedIn") act(joinEarlyAccess(view.session.githubId, path), (joined) => setNotice(`${joined.repo} is on the list. We'll let you know when it's ready.`));
    else location.assign(loginHrefFor(shown, `/slopbot?repo=${encodeURIComponent(path)}`));
  };
  return (
    <form className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm" onSubmit={submit}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 basis-64 font-medium">
          Your GitHub repo
          <Input className="mt-1" type="text" name="repo" value={repo} onChange={(event) => setRepo(event.currentTarget.value)} placeholder="owner/repository or GitHub link" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={300} required />
        </label>
        <Button type="submit" loading={busy} disabled={shown === undefined}>
          Join early access
        </Button>
      </div>
      <p className="text-muted-foreground">Free for public repos. Not ready yet: people on the list get it first. You sign in with GitHub, and nothing changes on your repo.</p>
      {notice ? <p role="status" className="font-medium text-foreground">{notice}</p> : null}
      {invalid ? <Alert variant="destructive">{repoInputRule}</Alert> : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
    </form>
  );
}
