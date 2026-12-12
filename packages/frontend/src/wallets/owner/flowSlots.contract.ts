import { vectors } from "../../kernels/vectors.ts";
import { slotOfText, type SlotRead } from "./flowSlots.ts";

const attemptId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const wallet = "11111111111111111111111111111111";
const blockhash = "11111111111111111111111111111111";
const signature = "z".repeat(87);
const plan = `{"kind":"solanaSetting","cap":"250000000","enabled":true,"blockhash":"${blockhash}"}`;
const solanaBase = { version: 1, attemptId, wallet, cap: "250000000", enabled: true, decimals: 9, hash: signature, solanaBlockhash: blockhash };
const invalidHashSource = JSON.stringify({ ...solanaBase, hashSource: "other" });

export const legacySolanaSettingHashIsFixedOnlyForWalletHashSource = vectors<string, SlotRead>([
  [JSON.stringify(solanaBase), { kind: "owned", slot: { account: 0, plan, attempt: { identity: attemptId, bytesId: "prepared", hash: "", candidate: signature } } }],
  [JSON.stringify({ ...solanaBase, hashSource: "wallet" }), { kind: "owned", slot: { account: 0, plan, attempt: { identity: attemptId, bytesId: "prepared", hash: signature, candidate: "" } } }],
  [JSON.stringify({ ...solanaBase, hashSource: "recovery" }), { kind: "owned", slot: { account: 0, plan, attempt: { identity: attemptId, bytesId: "prepared", hash: "", candidate: signature } } }],
  [invalidHashSource, { kind: "unreadable", text: invalidHashSource }],
], slotOfText);
