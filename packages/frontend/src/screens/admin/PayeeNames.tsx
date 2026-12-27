// spec/cards/payouts.md, "A payee's name is compared with the US Treasury's list, and a possible match waits for an administrator"
import type { CardPayeeNamesView, CardPayeeNameView } from "@repo/slopbot/client";
import { Alert, Button, ExternalLink, Field, Skeleton, Textarea } from "@repo/ui";
import { useState } from "react";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useRun } from "../setup/proposal/run.ts";
import { adminReadMessages, decidePayeeName, payeeNamesRead } from "./actions.vibe";
import { Fact, Facts, LoadFailure } from "./parts.tsx";
import { reasonLength, useChange } from "./useChange.ts";

type Props = { readonly runtime: PageRuntime; readonly actorId: string; readonly onAccessLost: () => void };
type Context = Props & { readonly onChanged: (names: CardPayeeNamesView) => void };
type Entry = CardPayeeNameView["entries"][number];

function Decide({ person, entry, ...context }: Context & { readonly person: CardPayeeNameView; readonly entry: Entry }) {
  const { busy, error, run } = useChange<CardPayeeNamesView>(context);
  const [reason, setReason] = useState("");
  const decide = (decision: "another-person" | "listed") => void run(decidePayeeName(context.actorId, { githubId: person.githubId, name: person.name, entryId: entry.entryId, decision, reason: reason.trim() }), () => setReason(""));
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        decide("another-person");
      }}
    >
      <Field label="Reason for the decision">
        <Textarea {...reasonLength} required value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" size="sm" loading={busy} disabled={busy}>
          Another person
        </Button>
        {entry.listed ? null : (
          <Button type="button" variant="outline" size="sm" disabled={busy || reason.trim().length < reasonLength.minLength} onClick={() => decide("listed")}>
            The one on the list
          </Button>
        )}
      </div>
    </form>
  );
}

function PersonEntry({ person, mayDecide, ...context }: Context & { readonly person: CardPayeeNameView; readonly mayDecide: boolean }) {
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <Facts>
        <Fact term="Account">{`${String(person.githubId)} (${person.login})`}</Fact>
        <Fact term="Name">{person.name}</Fact>
        <Fact term="Kind">{person.entity === "company" ? "Company" : "Person"}</Fact>
        <Fact term="Country">{person.country ?? "Not known"}</Fact>
        <Fact term="Projects">{person.repositories.join(", ")}</Fact>
      </Facts>
      {person.entries.map((entry) => (
        <div key={entry.entryId} className="flex flex-col gap-3 border-t border-border pt-4">
          <p className="text-sm">{entry.whole ? "This name has no Latin letters, so it was not compared. Search the Treasury's list by hand." : `Entry ${entry.entryId}: ${entry.names.join("; ")}`}</p>
          {entry.listed ? <p className="text-sm">An owner marked this person as the one on the list. Payments wait until an owner says it is another person.</p> : null}
          {mayDecide ? <Decide person={person} entry={entry} {...context} /> : null}
        </div>
      ))}
    </li>
  );
}

export function PayeeNames(props: Props) {
  const { runtime, actorId } = props;
  const [attempt, setAttempt] = useState(0);
  const [changed, setChanged] = useState<CardPayeeNamesView | null>(null);
  const read = useRun(runtime, `payee-names:${actorId}:${String(attempt)}`, () => payeeNamesRead(actorId), adminReadMessages.payeeNames);
  const shown = changed ?? (read?.status === "done" ? read.value : null);
  if (shown?.on === false) return null;
  return (
    <section aria-labelledby="admin-payee-names" className="flex flex-col gap-4">
      <h2 id="admin-payee-names" className="text-lg font-semibold text-foreground">
        Names to check
      </h2>
      {shown !== null ? (
        <>
          <p className="text-sm text-muted-foreground">
            A payment waits while its payee&apos;s name may be on the US Treasury&apos;s list. Compare the person with the entry on <ExternalLink href="https://sanctionssearch.ofac.treas.gov/">the Treasury&apos;s site</ExternalLink>.
            {shown.mayDecide ? "" : " Only an owner can decide."}
          </p>
          {shown.names.length === 0 ? (
            <p className="text-sm text-muted-foreground">No names wait</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {shown.names.map((person) => (
                <PersonEntry key={person.githubId} person={person} mayDecide={shown.mayDecide} {...props} onChanged={setChanged} />
              ))}
            </ul>
          )}
        </>
      ) : read?.status === "failed" ? (
        <LoadFailure message={read.message} onRetry={() => setAttempt((count) => count + 1)} />
      ) : (
        <Skeleton shape="table" count={1} label="Loading payee names" />
      )}
    </section>
  );
}
