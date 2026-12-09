// spec/settlement/prizePots.md, "Story: List funded prize pots"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"
import type { PrizePot } from "@repo/settlement/client";
import { Alert, Button, Card, CardTitle, EmptyState, PageHeader, Skeleton } from "@repo/ui";
import { retryOnce, useNow, useOnce } from "../../app/hooks.ts";
import type { PageProps } from "../../app/pages.ts";
import { PageShell } from "../../app/PageShell.tsx";
import { PrizesExplainer, PrizesLead, PrizesLinks, prizesStamp } from "./intro.tsx";
import { loadPots, prizeRuntime } from "./reads.vibe";
import { lockText, prizeText, ruleText, stakeText, windowText } from "./text.ts";

const listKey = "prizes";

export function PrizeFacts({ pot, now }: { pot: PrizePot; now: number }) {
  return (
    <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
      {pot.status === "registered" ? <li className="text-base font-semibold text-foreground">{stakeText(pot)}</li> : null}
      <li>{ruleText(pot)}</li>
      <li>{pot.repositories.map((repository) => repository.fullName).join(", ")}</li>
      <li>{windowText(pot, now)}</li>
      {pot.status === "registered" ? <li>{lockText(pot)}</li> : null}
    </ul>
  );
}

export function PrizesPage({ runtime }: PageProps) {
  const section = prizeRuntime(runtime);
  const read = useOnce(section, listKey, () => loadPots());
  const now = Math.floor(useNow() / 1000);
  return (
    <PageShell width="md" gap="6">
      <PageHeader title="Prizes for open-source work" />
      <p className="text-xs text-muted-foreground">{prizesStamp}</p>
      <div className="rounded-lg border border-border bg-card p-4 text-sm leading-prose text-foreground [&_a:not([class])]:text-primary [&_a:not([class])]:underline [&_a:not([class])]:underline-offset-4">
        <PrizesLead />
      </div>
      <section id="open-prizes" aria-labelledby="open-prizes-heading" className="flex flex-col gap-4">
        <h2 id="open-prizes-heading" className="text-base font-semibold">Open prizes</h2>
        {read.status === "running" ? <Skeleton shape="cards" label="Loading prizes" /> : null}
        {read.status === "failed" ? (
          <Alert variant="destructive" action={<Button variant="secondary" onClick={() => retryOnce(section, listKey)}>Try again</Button>}>
            Prizes could not load.
          </Alert>
        ) : null}
        {read.status === "done" && read.value.length === 0 ? <EmptyState title={prizeText.empty} /> : null}
        {read.status === "done" && read.value.length > 0 ? (
          <div aria-label="Open prizes list" className="grid gap-4 md:grid-cols-2">
            {read.value.map((pot) => (
              <Card key={pot.id} className="min-w-0">
                <CardTitle className="text-lg break-words">
                  <a className="text-foreground underline-offset-4 hover:underline" href={`/prizes/${encodeURIComponent(pot.id)}`}>{pot.title}</a>
                </CardTitle>
                <PrizeFacts pot={pot} now={now} />
              </Card>
            ))}
          </div>
        ) : null}
      </section>
      <article className="flex flex-col gap-4 text-sm leading-prose text-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_p]:text-muted-foreground [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        <PrizesExplainer />
      </article>
      <p className="border-t border-border pt-4 text-sm text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4">
        <PrizesLinks />
      </p>
    </PageShell>
  );
}
