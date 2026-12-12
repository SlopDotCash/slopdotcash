// spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import type { PrizePot } from "@repo/settlement/client";
import { eventPoolStartable } from "@repo/settlement/kernels/eventPool";
import { Alert, Button } from "@repo/ui";
import { retryOnce, useNow, useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { evmExplorerOrigin } from "../../kernels/explorers.ts";
import type { ShownProject } from "../projects/project.schema.ts";
import { openPrizeNetworks, type PrizeNetwork } from "./gate.ts";
import { PrizeFacts } from "./PrizesPage.tsx";
import { eventPoolsKey, loadEventPools, prizeRuntime } from "./reads.vibe";
import { prizeText, splitText } from "./text.ts";

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

type EventPoolsProps = { runtime: PageRuntime; project: Pick<ShownProject, "id" | "status" | "event">; open?: ReadonlyArray<PrizeNetwork> };

function Pool({ pot, now }: { pot: PrizePot; now: number }) {
  const split = splitText(pot);
  return (
    <li className="flex flex-col gap-1">
      <a className={linkClass} href={`/prizes/${encodeURIComponent(pot.id)}`}>{pot.title}</a>
      <PrizeFacts pot={pot} now={now} />
      {split === undefined ? null : <p className="text-sm">{split}</p>}
      {pot.vault === undefined ? null : <p className="text-sm"><a className={linkClass} href={`${evmExplorerOrigin(pot.network === "base-mainnet" ? "base" : "robinhood")}/address/${pot.vault}`}>Deposits and payments</a></p>}
    </li>
  );
}

export function EventPools({ runtime, project, open = openPrizeNetworks() }: EventPoolsProps) {
  const section = prizeRuntime(runtime);
  const now = Math.floor(useNow() / 1000);
  const key = eventPoolsKey(project.id);
  const { event } = project;
  const read = useOnce(section, key, () => loadEventPools(event === undefined ? undefined : project.id));
  if (event === undefined || read.status === "running") return null;
  if (read.status === "failed")
    return (
      <Alert variant="destructive" action={<Button variant="secondary" onClick={() => retryOnce(section, key)}>Try again</Button>}>
        {prizeText.poolFailed}
      </Alert>
    );
  const startable = project.status === "active" && open.length > 0 && eventPoolStartable(now, event);
  if (read.value.length === 0 && !startable) return null;
  return (
    <section aria-label="Contributor pool" className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold text-foreground">Contributor pool</h2>
      {read.value.length === 0 ? null : (
        <>
          <p className="text-sm text-muted-foreground">{prizeText.pool}</p>
          <ul className="flex flex-col gap-4">
            {read.value.map((pot) => <Pool key={pot.id} pot={pot} now={now} />)}
          </ul>
        </>
      )}
      {startable ? <p><a className={linkClass} href={`/prizes/new?project=${encodeURIComponent(project.id)}`}>Fund the contributor pool</a></p> : null}
    </section>
  );
}
