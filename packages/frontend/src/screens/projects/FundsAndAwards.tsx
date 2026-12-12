// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import type { PageRuntime } from "../../app/runtime.vibe";
import { OwnerAwards } from "../funding/awards/index.ts";
import { EscrowFunding, fundingProjectOf } from "../funding/vault/index.ts";
import type { NetworkPays } from "../public/funding.ts";
import type { ShownProject } from "./project.schema.ts";

export type FundsAndAwardsProps = {
  runtime: PageRuntime;
  project: Pick<ShownProject, "reward" | "record" | "status" | "rewardAsset">;
  awardMonths: ReadonlyArray<string>;
  networkPays: NetworkPays;
};

export function FundsAndAwards({ runtime, project, awardMonths, networkPays }: FundsAndAwardsProps) {
  const funding = project.reward.kind === "external-prize-share" ? undefined : fundingProjectOf(project.record);
  if (funding?.escrow === undefined) return null;
  return (
    <section id="funding" aria-label="Funds and awards" className="flex flex-col gap-8">
      <EscrowFunding runtime={runtime} project={funding} listing={{ active: project.status === "active", rewardAsset: project.rewardAsset, networkPays }} />
      <OwnerAwards runtime={runtime} project={funding} awardMonths={awardMonths} networkPays={networkPays} />
    </section>
  );
}
