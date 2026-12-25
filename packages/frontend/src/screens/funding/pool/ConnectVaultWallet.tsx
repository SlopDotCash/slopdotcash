// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/monthLock.md, "Story: Lock months from the owner's wallet"
import { Alert, WalletChooser } from "@repo/ui";
import { familyOf } from "../../../wallets/owner/commitments.vibe";
import { type Connection, connectWallet, followVault, vaultRuntime } from "../vault/funding.vibe";
import { useAction, useWalletOffers } from "../vault/hooks.ts";
import type { FundingDeployment, FundingProject } from "../vault/project.schema.ts";
import { useFollowed } from "../vault/VaultActions.tsx";

export type ConnectVaultWalletProps = {
  project: FundingProject;
  deployment: FundingDeployment;
  period: string;
  account: number;
  address?: string;
  onWallet: (connection: Connection) => void;
};

export function ConnectVaultWallet({ project, deployment, period, account, address, onWallet }: ConnectVaultWalletProps) {
  const runtime = vaultRuntime(project, deployment, period);
  useFollowed(runtime, `follow:${account}`, () => followVault(account));
  const offers = useWalletOffers(runtime);
  const { busy, error, act } = useAction(runtime);
  const family = familyOf(deployment);
  if (family === undefined) return null;
  return (
    <>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <WalletChooser
        legend="Connect the wallet that owns the vault"
        family={family}
        address={address}
        disabled={busy}
        wallets={offers.filter((offer) => offer.family === family).map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }))}
        onConnect={(offer) => act(connectWallet(Number(offer.id), false), onWallet)}
      />
    </>
  );
}
