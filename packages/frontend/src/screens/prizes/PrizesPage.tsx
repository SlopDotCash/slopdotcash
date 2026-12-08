// spec/settlement/prizePots.md, "Story: List funded prize pots"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"
import type { PrizePot } from "@repo/settlement/client";
import { Alert, Button, Card, CardTitle, EmptyState, PageHeader, Skeleton } from "@repo/ui";
import { retryOnce, useNow, useOnce } from "../../app/hooks.ts";
import type { PageProps } from "../../app/pages.ts";
import { PageShell } from "../../app/PageShell.tsx";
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
    <PageShell>
      <PageHeader title="Prize pots" />
      <p className="text-muted-foreground">
        Funded prizes for work on listed open-source repos. Each pot pays for merged work, or for the winners its sponsor names in public. <a className="text-primary underline underline-offset-4" href="/prize-pots">How prize pots work</a>
      </p>
      {read.status === "running" ? <Skeleton shape="cards" label="Loading prize pots" /> : null}
      {read.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="secondary" onClick={() => retryOnce(section, listKey)}>Try again</Button>}>
          Prize pots could not load.
        </Alert>
      ) : null}
      {read.status === "done" && read.value.length === 0 ? <EmptyState title={prizeText.empty} /> : null}
      {read.status === "done" && read.value.length > 0 ? (
        <section aria-label="Open prize pots" className="grid gap-4 md:grid-cols-2">
          {read.value.map((pot) => (
            <Card key={pot.id} className="min-w-0">
              <CardTitle className="text-lg break-words">
                <a className="text-foreground underline-offset-4 hover:underline" href={`/prizes/${encodeURIComponent(pot.id)}`}>{pot.title}</a>
              </CardTitle>
              <PrizeFacts pot={pot} now={now} />
            </Card>
          ))}
        </section>
      ) : null}
    </PageShell>
  );
}
