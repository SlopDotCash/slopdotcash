// spec/fees/distributionFunding.md, "A live funding transfer is signed only by the Worker, one at a time, and counts only from its finalized receipt"; spec/settlement/slopDistribution.md, "The poster posts the newest live tree that fits the growth cap, only once no funding transfer for it is open"
import type { D1Database } from "@repo/platform/bindings";

export interface JournaledSend {
  readonly tx: number;
  readonly tree: number;
  readonly amount: bigint;
  readonly feeWallet: string;
  readonly distributor: string;
  readonly nonce: number;
  readonly txId: string;
  readonly rawTx: string;
  readonly gasId: string;
  readonly runId: string;
  readonly maximumWei: bigint;
  readonly intentHash: string;
  readonly now: string;
}

export interface OpenSend {
  readonly tx: number;
  readonly tree: number;
  readonly phase: "submitted" | "unknown";
}

const evmAddress = /^0x[0-9a-f]{40}$/u;
const txHash = /^0x[0-9a-f]{64}$/u;

export async function openSends(db: D1Database): Promise<ReadonlyArray<OpenSend>> {
  const found = await db.prepare("SELECT tx, tree_id, phase FROM slop_distribution_funding_sends WHERE phase IN ('submitted', 'unknown') ORDER BY tx").all();
  return found.results.map((row) => ({ tx: Number(row.tx), tree: Number(row.tree_id), phase: row.phase === "unknown" ? "unknown" : "submitted" }));
}

export async function journalSend(db: D1Database, send: JournaledSend) {
  if (!evmAddress.test(send.feeWallet) || !evmAddress.test(send.distributor)) throw new Error("a funding send names the binding's fee wallet and distributor");
  if (send.amount <= 0n) throw new Error(`funding send ${send.tx} transfers no SLOP`);
  if (!txHash.test(send.txId) || send.maximumWei <= 0n) throw new Error(`funding send ${send.tx} has no signed transaction or native fee reservation`);
  await db.batch([
    db.prepare("INSERT INTO fee_native_gas (id, network, fee_wallet, nonce, intent_hash, run_id, maximum_wei, per_transaction_wei, per_day_wei, state, created_at) VALUES (?, 'robinhood', ?, ?, ?, ?, ?, ?, ?, 'reserved', ?)").bind(send.gasId, send.feeWallet, send.nonce, send.intentHash, send.runId, send.maximumWei.toString(), send.maximumWei.toString(), send.maximumWei.toString(), send.now),
    db.prepare("UPDATE fee_native_gas SET state = 'signed', tx_id = ? WHERE id = ? AND state = 'reserved'").bind(send.txId, send.gasId),
    db.prepare("INSERT INTO slop_distribution_funding_sends (tx, tree_id, amount_base, fee_wallet, distributor, evm_nonce, tx_id, raw_tx, native_gas_id, phase, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ? WHERE EXISTS (SELECT 1 FROM fee_native_gas WHERE id = ? AND state = 'signed')").bind(send.tx, send.tree, send.amount.toString(), send.feeWallet, send.distributor, send.nonce, send.txId, send.rawTx, send.gasId, send.now, send.now, send.gasId),
  ]);
}

export async function loseSend(db: D1Database, tx: number, reason: string, now: string) {
  await db.prepare("UPDATE slop_distribution_funding_sends SET phase = 'unknown', reason = ?, updated_at = ? WHERE tx = ? AND phase = 'submitted'").bind(reason, now, tx).run();
}

export async function settleSend(db: D1Database, tx: number, outcome: { readonly transferred: bigint } | { readonly reason: string }, now: string) {
  const update = "transferred" in outcome
    ? db.prepare("UPDATE slop_distribution_funding_sends SET phase = 'finalized', transferred_base = ?, reason = NULL, updated_at = ? WHERE tx = ? AND phase IN ('submitted', 'unknown')").bind(outcome.transferred.toString(), now, tx)
    : db.prepare("UPDATE slop_distribution_funding_sends SET phase = 'failed', reason = ?, updated_at = ? WHERE tx = ? AND phase IN ('submitted', 'unknown')").bind(outcome.reason, now, tx);
  const changed = await update.run();
  if (changed.meta.changes !== 1) throw new Error(`funding send ${tx} is not open`);
}
