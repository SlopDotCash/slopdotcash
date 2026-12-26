// spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
import { WalletChooser, type WalletChooserProps } from "@repo/ui";

const yourWallet = "Your wallet";

export function VaultWallet({ address, ...chooser }: WalletChooserProps) {
  if (address === undefined) return <WalletChooser {...chooser} />;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p aria-hidden className="text-sm font-medium text-foreground">
        {yourWallet}
      </p>
      <WalletChooser {...chooser} address={address} addressLabel={yourWallet} />
    </div>
  );
}
