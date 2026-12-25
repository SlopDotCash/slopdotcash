// spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
import { storageKeys } from "../../../platform/storage.vibe";
import { sessionSlots } from "../../../wallets/core/slots.ts";
import { readText } from "../../../wallets/owner/flowSlots.ts";
import type { FundingDeployment } from "../vault/project.schema.ts";

const keyOf = (deployment: FundingDeployment) => `${storageKeys.poolDeposit.key}${deployment.network}:${deployment.vault}`;

const savedPattern = /^(sent|final):(\d{1,39}):(\d{1,16})$/u;

export interface FinalDeposit {
  readonly sentFree: bigint;
  readonly atMs: number;
}

/** @throws {never} */
function savedFor(deployment: FundingDeployment): (FinalDeposit & { readonly final: boolean }) | undefined {
  const [, stage, free, at] = savedPattern.exec(readText(sessionSlots(), keyOf(deployment)) ?? "") ?? [];
  return free === undefined || at === undefined ? undefined : { final: stage === "final", sentFree: BigInt(free), atMs: Number(at) };
}

/** @throws {never} */
function save(deployment: FundingDeployment, text: string | undefined): void {
  const storage = sessionSlots();
  try {
    if (text === undefined) storage?.removeItem(keyOf(deployment));
    else storage?.setItem(keyOf(deployment), text);
  } catch {
    return;
  }
}

/** @throws {never} */
export function finalDepositOf(deployment: FundingDeployment): FinalDeposit | undefined {
  const saved = savedFor(deployment);
  return saved?.final === true ? saved : undefined;
}

/** @throws {never} */
export function depositSent(deployment: FundingDeployment, countedFree: bigint | undefined): void {
  save(deployment, countedFree === undefined ? undefined : `sent:${countedFree}:${Date.now()}`);
}

/** @throws {never} */
export function depositFinal(deployment: FundingDeployment): void {
  const saved = savedFor(deployment);
  if (saved?.final === false) save(deployment, `final:${saved.sentFree}:${Date.now()}`);
}

/** @throws {never} */
export function depositCounted(deployment: FundingDeployment): void {
  save(deployment, undefined);
}
