// spec/frontend/walletAttempt.md, "A late wallet reply changes only the slot that still holds its own attempt"
import { describe, expect, it } from "vitest";
import { slotOfText } from "../src/wallets/owner/flowSlots.ts";

const attemptId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const wallet = "11111111111111111111111111111111";
const blockhash = "11111111111111111111111111111111";
const solanaBase = {
  version: 1,
  attemptId,
  wallet,
  cap: "250000000",
  enabled: true,
  decimals: 9,
  solanaBlockhash: blockhash,
};
const citation = "spec/frontend/walletAttempt.md, \"A late wallet reply changes only the slot that still holds its own attempt\"";

describe("legacy Solana slot hashes accept only 64-byte signatures", () => {
  it(`an 86-character hash that decodes to 63 bytes is unreadable (${citation})`, () => {
    const text = JSON.stringify({ ...solanaBase, hash: "z".repeat(86) });
    expect(slotOfText(text)).toEqual({ kind: "unreadable", text });
  });

  it(`an 86-character hash that decodes to 64 bytes is still recovered (${citation})`, () => {
    const hash = `11${"z".repeat(84)}`;
    const read = slotOfText(JSON.stringify({ ...solanaBase, hash }));
    expect(read).toMatchObject({ kind: "owned", slot: { attempt: { candidate: hash } } });
  });

  it(`an 88-character hash of 88 zero bytes is unreadable (${citation})`, () => {
    const text = JSON.stringify({ ...solanaBase, hash: "1".repeat(88) });
    expect(slotOfText(text)).toEqual({ kind: "unreadable", text });
  });

  it(`an 87-character hash that decodes to 64 bytes is still recovered (${citation})`, () => {
    const hash = "z".repeat(87);
    const read = slotOfText(JSON.stringify({ ...solanaBase, hash }));
    expect(read).toMatchObject({ kind: "owned", slot: { attempt: { candidate: hash } } });
  });

  it(`a release hash that is not a signature is unreadable (${citation})`, () => {
    const text = JSON.stringify({ attemptId, planId: "ab".repeat(32), hash: "z".repeat(86) });
    expect(slotOfText(text)).toEqual({ kind: "unreadable", text });
  });

  it(`a release hash that is an EVM hash is still recovered (${citation})`, () => {
    const hash = `0x${"ab".repeat(32)}`;
    const read = slotOfText(JSON.stringify({ attemptId, planId: "ab".repeat(32), hash }));
    expect(read).toMatchObject({ kind: "owned", slot: { attempt: { hash } } });
  });
});
