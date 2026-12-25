// spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"; spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"; spec/frontend/ownerVault.md, "A flow sends only after storage saves its attempt"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
import { Button, Skeleton } from "@repo/ui";
import { lazy, Suspense, useState } from "react";
import { noRefundDisclosure } from "../../../../gen/frontend__projections.ts";
import { networkLabel } from "../../../kernels/assetText.ts";
import { type ProjectMoved, savedRequestHeld } from "./funding.vibe";
import type { VaultActionsProps } from "./VaultActions.tsx";

const VaultActions = lazy(() => import("./VaultActions.tsx").then((module) => ({ default: module.VaultActions })));

type Forwarded = "pool" | "suggested" | "connectOffer" | "counted" | "titled" | "sayWhenSent" | "waiting" | "onWallet" | "onChanged" | "onOutdated" | "onDepositSent";

export type PublicVaultFundingProps = Pick<VaultActionsProps, "project" | "deployment" | "period" | "account" | "active" | "onFinalized" | Forwarded> & {
  onProjectMoved: (moved: ProjectMoved) => void;
  showNetwork?: boolean;
  startOpen?: boolean;
};

export function PublicVaultFunding({ showNetwork = false, startOpen = false, ...form }: PublicVaultFundingProps) {
  const { project, deployment, period, account, active = true } = form;
  const [open, setOpen] = useState(startOpen);
  if (!open && savedRequestHeld(project, deployment, period, account)) setOpen(true);
  return (
    <div className="flex flex-col gap-3">
      {active ? <p className="text-sm text-foreground">{noRefundDisclosure}</p> : null}
      {open ? (
        <Suspense fallback={<Skeleton shape="form" label="Loading the funding form" />}>
          <VaultActions depositOnly {...form} />
        </Suspense>
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
          Fund this project{showNetwork ? ` · ${networkLabel(deployment.network)}` : ""}
        </Button>
      )}
    </div>
  );
}
