// spec/backend/wantedItems.md, "Story: Post the work a project wants on Slop"; spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"; spec/backend/wantedItems.md, "An open item is finished once, as done or withdrawn, and then never changes"; spec/backend/wantedItems.md, "A write is a same-origin JSON request from a current owner naming an action"
import { type WantedItem, wantedAnchor, wantedLinkLabel } from "@repo/backend/client";
import { Alert, Button, Skeleton, sectionTitle } from "@repo/ui";
import { Exit } from "effect";
import { useState } from "react";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { SelectField, TextField } from "../fields/ProjectFields.tsx";
import { failureMessage, useRun } from "../proposal/run.ts";
import { ownerWantedItems, sendWanted, type WantedChange, wantedUnconfirmed } from "./actions.vibe";
import type { ManagedManifest } from "./manifest.schema.ts";

export type WantedWorkProps = {
  runtime: PageRuntime;
  manifest: ManagedManifest;
  actorId: string;
  onAccessLost: () => void;
};

type Sending = { readonly status: "idle" } | { readonly status: "sending"; readonly key: string } | { readonly status: "failed"; readonly message: string };

/** @throws {never} */
function listedPath(entry: ManagedManifest["repositories"][number]): string {
  const path = entry.githubUrl === undefined ? undefined : URL.parse(entry.githubUrl)?.pathname.replace(/^\/|\/$/gu, "");
  return path === undefined || path === "" ? entry.id : path;
}

export function WantedWork({ runtime, manifest, actorId, onAccessLost }: WantedWorkProps) {
  const repositories = manifest.repositories.map(listedPath);
  const [items, setItems] = useState<ReadonlyArray<WantedItem>>();
  const [repository, setRepository] = useState(repositories[0]?.toLowerCase() ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sending, setSending] = useState<Sending>({ status: "idle" });
  const [reloads, setReloads] = useState(0);
  const read = useRun(runtime, `wanted:${manifest.id}:${actorId}:${reloads}`, () => ownerWantedItems(manifest.id), "Wanted work could not load.", { settle: setItems });
  const shown = items ?? (read?.status === "done" ? read.value : undefined);
  const busy = sending.status === "sending";

  const send = async (key: string, change: WantedChange, apply: (answer: WantedItem, list: ReadonlyArray<WantedItem>) => ReadonlyArray<WantedItem>) => {
    if (busy || shown === undefined) return;
    setSending({ status: "sending", key });
    const exit = await runtime.runPromiseExit(sendWanted(manifest.id, change, actorId));
    if (Exit.isSuccess(exit)) {
      setItems((current) => apply(exit.value, current ?? shown));
      setSending({ status: "idle" });
      return true;
    }
    const failure = Exit.findErrorOption(exit);
    const refused = failure._tag === "Some" && failure.value._tag === "EditorRefused" ? failure.value : undefined;
    if (refused?.accessLost) onAccessLost();
    setSending({ status: "failed", message: refused?.message ?? failureMessage(exit.cause, wantedUnconfirmed) });
    return false;
  };

  const add = async () => {
    const submittedTitle = title;
    const submittedDescription = description;
    const added = await send("add", { action: "add", repository, title: submittedTitle.trim(), description: submittedDescription.trim() }, (item, list) => [item, ...list]);
    if (!added) return;
    setTitle((current) => (current === submittedTitle ? "" : current));
    setDescription((current) => (current === submittedDescription ? "" : current));
  };

  const finish = (item: WantedItem, action: "done" | "withdraw") => void send(`${action}:${item.number}`, { action, number: item.number }, (_, list) => list.filter((entry) => entry.number !== item.number));

  return (
    <section aria-label="Wanted work" className="flex flex-col gap-4">
      <h2 className={sectionTitle}>Wanted work</h2>
      <p className="text-sm text-muted-foreground">
        Contributors link a pull request to an item with a line <code>{wantedLinkLabel}: &lt;item link&gt;</code> in its description.
      </p>
      <div className="flex flex-col gap-4">
        <SelectField label="Repository" name="wantedRepository" value={repository} options={repositories.map((path) => [path.toLowerCase(), path] as const)} disabled={busy} onChange={setRepository} />
        <TextField label="Title" name="wantedTitle" value={title} onChange={setTitle} />
        <TextField label="Description" name="wantedDescription" multiline value={description} onChange={setDescription} />
        <Button variant="secondary" className="self-start" loading={sending.status === "sending" && sending.key === "add"} disabled={busy || shown === undefined || repository === "" || title.trim() === "" || description.trim() === ""} onClick={() => void add()}>
          Add
        </Button>
      </div>
      {sending.status === "failed" ? <Alert variant="destructive">{sending.message}</Alert> : null}
      {shown === undefined ? (
        read?.status === "failed" ? (
          <Alert
            variant="destructive"
            action={
              <Button variant="outline" size="sm" onClick={() => setReloads((count) => count + 1)}>
                Retry
              </Button>
            }
          >
            {read.message}
          </Alert>
        ) : (
          <div className="flex flex-col gap-3" aria-busy="true">
            <span role="status" aria-label="Loading wanted work…" className="sr-only">
              Loading wanted work…
            </span>
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        )
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground">Nothing open</p>
      ) : (
        <ul aria-label="Open wanted items" className="flex flex-col" data-ui-reveal="">
          {shown.map((item) => (
            <li key={item.number} className="flex flex-wrap items-center gap-3 border-t border-border py-3">
              <a href={`/projects/${manifest.slug}#${wantedAnchor(item.number)}`} className="min-w-0 flex-1 break-words text-foreground underline underline-offset-4">
                {item.title}
              </a>
              <span className="text-xs text-muted-foreground">{item.repository}</span>
              <Button variant="outline" size="sm" aria-label={`Done: ${item.title}`} loading={sending.status === "sending" && sending.key === `done:${item.number}`} disabled={busy} onClick={() => finish(item, "done")}>
                Done
              </Button>
              <Button variant="ghost" size="sm" aria-label={`Withdraw: ${item.title}`} loading={sending.status === "sending" && sending.key === `withdraw:${item.number}`} disabled={busy} onClick={() => finish(item, "withdraw")}>
                Withdraw
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
