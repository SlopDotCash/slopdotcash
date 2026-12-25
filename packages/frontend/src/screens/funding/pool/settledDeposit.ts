// spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
import { storageKeys } from "../../../platform/storage.vibe";
import { sessionSlots } from "../../../wallets/core/slots.ts";
import { readText } from "../../../wallets/owner/flowSlots.ts";
import type { FundingDeployment } from "../vault/project.schema.ts";

const keyOf = (deployment: FundingDeployment) => `${storageKeys.poolDeposit.key}${deployment.network}:${deployment.vault}`;

/** @throws {never} */
export function settledFrom(deployment: FundingDeployment): string | undefined {
  return readText(sessionSlots(), keyOf(deployment)) ?? undefined;
}

/** @throws {never} */
export function markSettled(deployment: FundingDeployment, countedFree: string | undefined): void {
  const storage = sessionSlots();
  try {
    if (countedFree === undefined) storage?.removeItem(keyOf(deployment));
    else storage?.setItem(keyOf(deployment), countedFree);
  } catch {
    return;
  }
}
