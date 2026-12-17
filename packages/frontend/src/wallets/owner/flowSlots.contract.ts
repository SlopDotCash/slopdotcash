import { vectors } from "../../kernels/vectors.ts";
import { compareAndWrite, slotOfText, type SlotRead } from "./flowSlots.ts";
import type { SlotStorage } from "../core/slots.ts";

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

export const aSlotAlreadyHoldingTheNextTextNeedsNoWrite = vectors<
  readonly [string | null, string | null, string | null, boolean],
  readonly [boolean, string | null, number]
>(
  [
    [["slot", "slot", "slot", true], [true, "slot", 0]],
    [[null, null, null, true], [true, null, 0]],
    [["old", "old", "new", false], [true, "new", 1]],
    [["other", "old", "old", false], [false, "other", 0]],
    [["old", "old", "new", true], [false, "old", 1]],
  ],
  ([current, expected, next, writeThrows]) => {
    let stored = current;
    let writes = 0;
    const storage: SlotStorage = {
      getItem: () => stored,
      setItem: (_key, value) => {
        writes += 1;
        if (writeThrows) throw new Error("storage is full");
        stored = value;
      },
      removeItem: () => {
        writes += 1;
        if (writeThrows) throw new Error("storage is full");
        stored = null;
      },
    };
    return [compareAndWrite(storage, "slot", expected, next), stored, writes] as const;
  },
);
