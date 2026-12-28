// spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
import { storageKeys } from "../../../platform/storage.vibe";
import { sessionSlots } from "../../../wallets/core/slots.ts";
import { readText } from "../../../wallets/owner/flowSlots.ts";
import type { SettledVault } from "../vault/VaultSetup.tsx";

const keyOf = ({ network, vault }: SettledVault) => `${storageKeys.poolDeposit.key}${network}:${/^0x[0-9a-f]+$/iu.test(vault) ? vault.toLowerCase() : vault}`;

const savedPattern = /^(sent|final):(\d{1,39}|-):(\d{1,39}|-):(\d{1,16})(?::([0-9A-Za-z]{1,100}))?$/u;

export interface FinalDeposit {
  readonly sentFree: bigint | undefined;
  readonly liveFree: bigint | undefined;
  readonly atMs: number;
  readonly hash: string | undefined;
}

const baseOf = (text: string) => (text === "-" ? undefined : BigInt(text));

/** @throws {never} */
function savedFor(vault: SettledVault): (FinalDeposit & { readonly final: boolean }) | undefined {
  const [, stage, sent, live, at, hash] = savedPattern.exec(readText(sessionSlots(), keyOf(vault)) ?? "") ?? [];
  return sent === undefined || live === undefined || at === undefined ? undefined : { final: stage === "final", sentFree: baseOf(sent), liveFree: baseOf(live), atMs: Number(at), hash };
}

/** @throws {never} */
function save(vault: SettledVault, text: string | undefined): void {
  const storage = sessionSlots();
  try {
    if (text === undefined) storage?.removeItem(keyOf(vault));
    else storage?.setItem(keyOf(vault), text);
  } catch {
    return;
  }
}

/** @throws {never} */
export function finalDepositOf(vault: SettledVault): FinalDeposit | undefined {
  const saved = savedFor(vault);
  return saved?.final === true ? saved : undefined;
}

/** @throws {never} */
export function depositSent(vault: SettledVault, countedFree: bigint | undefined): void {
  save(vault, countedFree === undefined ? undefined : `sent:${countedFree}:-:${Date.now()}`);
}

/** @throws {never} */
export function depositFinal(vault: SettledVault, countedFree: bigint | undefined, liveFree: bigint | undefined, hash?: string): void {
  const saved = savedFor(vault);
  save(vault, `final:${(saved === undefined ? countedFree : saved.sentFree) ?? "-"}:${liveFree ?? "-"}:${Date.now()}${hash === undefined ? "" : `:${hash}`}`);
}

/** @throws {never} */
export function depositCounted(vault: SettledVault): void {
  save(vault, undefined);
}
