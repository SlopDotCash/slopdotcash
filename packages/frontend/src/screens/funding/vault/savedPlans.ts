// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"; spec/settlement/escrow.md, "Only the owner withdraws unused free funds, to itself, less a 2% fee rounded up"
import { U256_MAX, decodeUint } from "@repo/settlement/chain/evm/abi";
import { EVM_NATIVE_ASSET, SOLANA_NATIVE_ASSET } from "@repo/settlement/kernels/networks";
import { storageKeys } from "../../../platform/storage.vibe";
import type { SlotStorage } from "../../../wallets/core/slots.ts";
import { type MonthlySetting, settingOf } from "../../../wallets/owner/commitmentCalls.ts";
import { familyOf } from "../../../wallets/owner/commitments.vibe";
import type { Operation, Step, VaultCallTerms } from "../../../wallets/owner/evmCalls.ts";
import { readText, slotOfText } from "../../../wallets/owner/flowSlots.ts";
import { type EvmBatchPlan, type OwnerPlan, planOf } from "../../../wallets/owner/ownerPlans.schema.ts";
import type { SolanaVaultTerms } from "../../../wallets/owner/solanaPlans.ts";
import type { FundingDeployment } from "./project.schema.ts";

const recordedText = (value: string) => value.trim();
const recordedWord = (value: string) => value.trim().toLowerCase();
const recordedAddress = (value: string) => {
  const recorded = value.trim();
  return recorded.toLowerCase().startsWith("0x") ? recorded.toLowerCase() : recorded;
};

export interface SavedTransfer {
  readonly operation: Operation;
  readonly step: Step;
  readonly gross: bigint;
}

const shapes: ReadonlyArray<readonly [Operation, Step]> = [
  ["deposit", "send"],
  ["withdraw", "send"],
  ["deposit", "approve"],
  ["deposit", "reset"],
];

/** @throws {never} */
const lastWord = (data: string) => `0x${data.slice(-64)}`;

/** @throws {never} */
export function evmTerms(vault: { readonly vault: string; readonly asset: string }): VaultCallTerms {
  const asset = recordedText(vault.asset);
  return { vault: recordedText(vault.vault), asset, native: asset.toLowerCase() === EVM_NATIVE_ASSET };
}

/** @throws {never} */
export function solanaTerms(deployment: FundingDeployment): SolanaVaultTerms | undefined {
  const programId = deployment.programId ? recordedText(deployment.programId) : deployment.programId;
  const projectPda = deployment.projectPda ? recordedText(deployment.projectPda) : deployment.projectPda;
  const recorded = { ...deployment, network: recordedWord(deployment.network), asset: recordedText(deployment.asset), owner: recordedText(deployment.owner), programId, projectPda };
  if (familyOf(recorded) !== "solana" || !programId || !projectPda) return undefined;
  return { program: programId, project: projectPda, owner: recorded.owner, mint: recorded.asset === SOLANA_NATIVE_ASSET ? null : recorded.asset, tokenProgram: null };
}

/** @throws {never} */
export function transferCandidates(plan: OwnerPlan | undefined): ReadonlyArray<SavedTransfer> {
  const kind = plan === undefined ? undefined : recordedText(plan.kind);
  const call = kind === "evmDeposit" && plan?.kind !== undefined ? (plan as { call: { value: string; data: string } }).call : kind === "evmCall" ? (plan as { value: string; data: string }) : undefined;
  if (call === undefined) return [];
  const value = BigInt(recordedText(call.value));
  const amount = value > 0n ? value : decodeUint(lastWord(recordedText(call.data)), U256_MAX);
  if (amount === undefined) return [];
  return shapes.map(([operation, step]) => ({ operation, step, gross: step === "reset" ? 0n : amount }));
}

/** @throws {never} */
export function sameBatch(saved: EvmBatchPlan, expected: EvmBatchPlan): boolean {
  return (
    recordedAddress(saved.from) === recordedAddress(expected.from) &&
    saved.chainId === expected.chainId &&
    saved.calls.length === expected.calls.length &&
    expected.calls.every((call, index) => {
      const kept = saved.calls[index];
      return kept !== undefined && recordedAddress(kept.to) === recordedAddress(call.to) && recordedWord(kept.data) === recordedWord(call.data) && recordedText(kept.value) === recordedText(call.value);
    })
  );
}

/** @throws {never} */
export function savedSetting(plan: OwnerPlan | undefined): MonthlySetting | undefined {
  const kind = plan === undefined ? undefined : recordedText(plan.kind);
  if ((kind === "solanaSetting" || kind === "evmSetting") && plan !== undefined && "cap" in plan) return { cap: BigInt(recordedText(plan.cap)), enabled: plan.enabled };
  return kind === "evmCall" && plan !== undefined && "data" in plan ? settingOf(`0x${recordedText(plan.data).slice(10, 74)}`, `0x${recordedText(plan.data).slice(74, 138)}`) : undefined;
}

export interface VaultKeys {
  readonly creation: string;
  readonly transfer: string;
  readonly batch: string;
  readonly commitment: string;
  readonly setting: string;
  readonly release: string;
}

/** @throws {never} */
export function vaultKeys(projectId: string, deployment: FundingDeployment, period: string): VaultKeys {
  const project = recordedText(projectId);
  const network = recordedWord(deployment.network);
  const vault = recordedAddress(deployment.vault);
  const target = `${network}:${vault}:${recordedAddress(deployment.asset)}`;
  const recordedPeriod = recordedText(period);
  return {
    creation: `${storageKeys.vaultSetup.key}${project}`,
    transfer: `${storageKeys.vaultAction.key}${target}`,
    batch: `${storageKeys.vaultAction.key}${target}:batch`,
    commitment: `${storageKeys.awardCommitment.key}${project}:${recordedPeriod}`,
    setting: `${storageKeys.vaultMonthly.key}${network}:${vault}`,
    release: `${storageKeys.monthlyRelease.key}${project}:${recordedPeriod}:${network}`,
  };
}

/** @throws {never} */
export function storedPlan(storage: SlotStorage | undefined, key: string): OwnerPlan | undefined {
  const read = slotOfText(readText(storage, recordedText(key)));
  return read.kind === "owned" ? planOf(read.slot.plan) : undefined;
}

/** @throws {never} */
export function periodOf(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 7);
}
