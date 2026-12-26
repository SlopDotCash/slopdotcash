// spec/frontend/fundPool.md, "Every way into a pool leads to this page"; spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import type { SetupStatus } from "@repo/backend/client";
import { setupLinksToPool, startsPool } from "../../../../gen/frontend__fundPool.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import type { PoolStanding } from "../../funding/pool/poolKind.ts";
import { useVaultAccess } from "../../funding/pool/useVaultAccess.ts";
import { SetupStatusPanel } from "./SetupStatusPanel.tsx";

export type StartedSetupProps = {
  runtime: PageRuntime;
  projectId: string;
  actorId: string;
  initial: SetupStatus;
  pool: PoolStanding;
  offered?: boolean;
};

export function StartedSetup({ runtime, projectId, actorId, initial, pool, offered = false }: StartedSetupProps) {
  const { access } = useVaultAccess(runtime, projectId, !offered && startsPool(pool.kind, pool.vaultRecorded) ? actorId : undefined);
  const linksToPool = !offered && setupLinksToPool(pool.kind, pool.vaultRecorded, pool.amountSaved, access?.kind === "Owner");
  return <SetupStatusPanel runtime={runtime} projectId={projectId} linksToPool={linksToPool} actorId={actorId} initial={initial} showProjectLink={false} />;
}
