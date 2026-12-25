// spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
import { formatAssetAmount } from "../../kernels/assetText.ts";

export const balanceUnchecked = "The vault's balance could not be checked, so nothing was sent. Try again.";

export interface VaultToken {
  readonly network: string;
  readonly asset: string;
}

/** @throws {RangeError} */
export function depositArrived(amount: bigint, vault: VaultToken, decimals: number): string {
  return `A deposit of ${formatAssetAmount(amount, { network: vault.network, assetAddress: vault.asset, assetDecimals: decimals })} has arrived and is waiting to be final. Nothing needs to be sent now. Come back in a little while.`;
}

/** @throws {RangeError} */
export function receivedSince(openedFree: bigint, liveFree: bigint, vault: VaultToken, decimals: number): string {
  return `The vault received ${formatAssetAmount(liveFree - openedFree, { network: vault.network, assetAddress: vault.asset, assetDecimals: decimals })} since you opened this. Check the amount again.`;
}
