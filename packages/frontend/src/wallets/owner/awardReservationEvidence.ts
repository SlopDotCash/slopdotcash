// spec/frontend/ownerMonthly.md, "An October award batch preserves every reviewed source and requires an exact finalized receipt"
import { evmAddress, U64_MAX, U128_MAX } from "@repo/settlement/chain/evm/abi";
import { type EscrowEvent, EVENT_TOPICS } from "@repo/settlement/chain/evm/events";
import type { CommitmentPlan } from "@repo/settlement/client";
import { ordinaryFeeBase } from "@repo/settlement/kernels/fees";
import { type AwardReservation, type AwardReservationPlan, type AwardReservationScope, octoberBaseAwardScope, uniqueAwardReservations } from "../../../gen/frontend__ownerMonthly.ts";
import { baseUnits, commitmentCall, deploymentOf } from "./commitmentCalls.ts";
import type { EvmAwardBatchPlan } from "./ownerPlans.schema.ts";
import { type WalletReceipt, vaultEvents } from "./evmEvidence.ts";

const digest = /^[a-f0-9]{64}$/u;
const zeroSource = "0".repeat(64);

interface PreparedAwardReservationBatch {
  readonly plan: AwardReservationPlan;
  readonly calls: EvmAwardBatchPlan["calls"];
}

/** @throws {RangeError} */
export function prepareOwnerAwardReservationBatch(
  scope: AwardReservationScope,
  frozenActors: ReadonlyArray<string>,
  fundedPlans: ReadonlyArray<CommitmentPlan>,
): PreparedAwardReservationBatch | undefined {
  const vault = evmAddress(scope.vault);
  const owner = evmAddress(scope.owner);
  const asset = evmAddress(scope.asset);
  if (!octoberBaseAwardScope(scope) || vault === undefined || owner === undefined || asset === undefined
    || !Number.isSafeInteger(scope.revision) || !digest.test(scope.manifest) || !digest.test(scope.snapshot)
    || fundedPlans.length !== frozenActors.length) return undefined;

  const awards: AwardReservation[] = [];
  const calls: Array<EvmAwardBatchPlan["calls"][number]> = [];
  let totalGross = 0n;
  for (const [index, plan] of fundedPlans.entries()) {
    const deployment = deploymentOf(plan.deployment);
    const row = plan.award;
    if (plan.schemaVersion !== "2" || plan.projectId !== scope.project || plan.cycleId !== scope.cycle
      || plan.manifestSha256 !== scope.manifest || plan.snapshotSha256 !== scope.snapshot || deployment?.network !== scope.network
      || evmAddress(deployment.vault) !== vault || evmAddress(deployment.owner) !== owner || evmAddress(deployment.asset) !== asset
      || row.githubUserId !== frozenActors[index] || !digest.test(row.sourceDigest) || row.sourceDigest === zeroSource) return undefined;

    const actor = baseUnits(row.githubUserId, true);
    const gross = baseUnits(row.gross, true);
    if (actor === undefined || actor > U64_MAX || gross === undefined || gross > U128_MAX) return undefined;
    totalGross += gross;
    if (totalGross > U128_MAX) return undefined;
    const fee = ordinaryFeeBase(gross);
    if (row.fee !== fee.toString() || row.net !== (gross - fee).toString()) return undefined;
    const commitment = commitmentCall(BigInt(scope.chainId), vault, row.sourceDigest, row.githubUserId, gross);
    awards.push({ id: commitment.id, actor: row.githubUserId, source: `0x${row.sourceDigest}`, gross: row.gross, fee: row.fee });
    calls.push({ to: vault, data: commitment.data, value: "0x0" });
  }

  return uniqueAwardReservations(awards) ? { plan: { scope: { ...scope, vault, owner, asset }, awards }, calls } : undefined;
}

/** @throws {never} */
export function awardReservationOf(event: Extract<EscrowEvent, { readonly name: "AwardCommitted" }>): AwardReservation {
  return {
    id: event.id,
    actor: event.actor.toString(),
    source: event.sourceDigest,
    gross: event.gross.toString(),
    fee: event.fee.toString(),
  };
}

/** @throws {never} */
export function awardReservationsInReceipt(vault: string, receipt: WalletReceipt): AwardReservation[] | undefined {
  const logs = receipt.logs.filter((log) => log.address.toLowerCase() === vault.toLowerCase() && log.topics[0]?.toLowerCase() === EVENT_TOPICS.AwardCommitted);
  let lastIndex = -1;
  for (const log of logs) {
    if (log.removed || log.blockNumber !== receipt.blockNumber || log.blockHash !== receipt.blockHash
      || log.transactionHash.toLowerCase() !== receipt.transactionHash.toLowerCase() || log.logIndex <= lastIndex) return undefined;
    lastIndex = log.logIndex;
  }
  const events = vaultEvents(vault, { ...receipt, logs }, "AwardCommitted");
  if (events.length !== logs.length) return undefined;
  return events.flatMap(({ event }) => event.name === "AwardCommitted" ? [awardReservationOf(event)] : []);
}
