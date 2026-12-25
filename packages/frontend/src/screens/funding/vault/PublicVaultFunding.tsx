// spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"; spec/frontend/ownerVault.md, "A flow sends only after storage saves its attempt"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"
import { Button, Skeleton } from "@repo/ui";
import { lazy, Suspense, useState } from "react";
import { noRefundDisclosure } from "../../../../gen/frontend__projections.ts";
import { networkLabel } from "../../../kernels/assetText.ts";
import { savedRequestHeld } from "./funding.vibe";
import type { FundingDeployment, FundingProject } from "./project.schema.ts";

const VaultActions = lazy(() => import("./VaultActions.tsx").then((module) => ({ default: module.VaultActions })));

export type PublicVaultFundingProps = {
  project: FundingProject;
  deployment: FundingDeployment;
  period: string;
  account: number;
  showNetwork: boolean;
  onFinalized: () => void;
};

export function PublicVaultFunding({ project, deployment, period, account, showNetwork, onFinalized }: PublicVaultFundingProps) {
  const [open, setOpen] = useState(false);
  if (!open && savedRequestHeld(project, deployment, period, account)) setOpen(true);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-foreground">{noRefundDisclosure}</p>
      {open ? (
        <Suspense fallback={<Skeleton shape="form" label="Loading the funding form" />}>
          <VaultActions depositOnly project={project} deployment={deployment} period={period} account={account} onFinalized={onFinalized} />
        </Suspense>
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
          Fund this project{showNetwork ? ` · ${networkLabel(deployment.network)}` : ""}
        </Button>
      )}
    </div>
  );
}
