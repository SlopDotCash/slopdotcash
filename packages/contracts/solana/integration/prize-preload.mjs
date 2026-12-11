/** Genesis accounts of the prize validator suite: the exact program bytes at
 * target/deploy/slop_prize.so with canonical upgradeable-loader metadata (as program-genesis.mjs
 * does for the escrow), the local payer as upgrade authority, so the payer can sign
 * initialize_config as the deployer does. Local state only; never a mainnet write.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@solana/web3.js";
import {
  addresses,
  BPF_UPGRADEABLE_LOADER,
  PROGRAM_ID,
} from "./prize.mjs";

export const PROGRAM_PATH = "target/deploy/slop_prize.so";

mkdirSync(".local", { recursive: true });
const authority = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(
      readFileSync(process.env.ANCHOR_WALLET ?? ".local/payer.json", "utf8"),
    ),
  ),
).publicKey;
const programData = addresses.programData();
const pointer = Buffer.alloc(36);
pointer.writeUInt32LE(2);
programData.toBuffer().copy(pointer, 4);
const header = Buffer.alloc(45);
header.writeUInt32LE(3);
header[12] = 1;
authority.toBuffer().copy(header, 13);
const output = [];
for (const [label, address, bytes, executable] of [
  ["program", PROGRAM_ID, pointer, true],
  [
    "program-data",
    programData,
    Buffer.concat([header, readFileSync(PROGRAM_PATH)]),
    false,
  ],
]) {
  const path = `.local/prize-${label}.json`;
  writeFileSync(
    path,
    JSON.stringify({
      pubkey: address.toBase58(),
      account: {
        lamports: 100_000_000_000,
        data: [bytes.toString("base64"), "base64"],
        owner: BPF_UPGRADEABLE_LOADER.toBase58(),
        executable,
        rentEpoch: 0,
        space: bytes.length,
      },
    }),
  );
  output.push(`--account ${address.toBase58()} ${path}`);
}
process.stdout.write(`${output.join(" ")}\n`);
