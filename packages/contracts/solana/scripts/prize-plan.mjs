#!/usr/bin/env node
/**
 * Read-only planner for the prize program's deployment runbook
 * (docs/solana-prize-deploy-runbook.md). It reads the cluster and prints unsigned
 * transactions and read-backs. It never reads a key file, never signs and never sends.
 *
 *   node scripts/prize-plan.mjs <mode> prize-input.json
 *
 * Modes:
 *   initialize    the unsigned `initialize_config` for the upgrade authority; binding delay 0
 *   allow-mint    the `set_allowed_mint` instruction for the registrar (a Squads vault, which
 *                 also pays the rent), and the mint's facts to compare with a primary source
 *   read-config   the program, every Config field and the mint, each compared with the input
 *   smoke-create  `create_prize` and its deposit of 100 base units, one transaction, by
 *                 `smokeOwner`, for a sponsor-picks prize whose window ends `smokeWindowSeconds`
 *                 (default 120) after the cluster's time
 *   smoke-deposit one more base unit into the smoke prize from `smokeFunder`, while it is open
 *   smoke-bind    `bind_wallet` of the smoke actor to `smokeWallet`, for the identity authority
 *                 and that wallet
 *   smoke-stage   `open_staging` and `stage_entries` of the two smoke picks, by `smokeOwner`
 *   smoke-picks   without `picksSignature`: the picks message for the split signer to sign;
 *                 with it: the Ed25519 check, `commit_picks` and both award commits, by
 *                 `smokeOwner`
 *   smoke-pay     both payments and `claim_fees`, paid for by `payer`
 *   smoke-read    every balance and record of the smoke prize, compared with what it must hold
 *
 * The input file holds `programId`, `upgradeAuthority` (null once removed) and `codeSha256`,
 * the Config keys `registrar`, `identityAuthority`, `splitSigner`, `feeRecipient`, the
 * `network` domain (64 hex digits), `mint`, and for the smoke test `smokeOwner`, `smokeWallet`,
 * `smokeNonce` (a decimal string), `payer` and optionally `smokeFunder`, `smokeWindowSeconds`
 * and `picksSignature` (128 hex digits). The RPC URL, the expected genesis hash and a fresh
 * blockhash come from SLOP_SOLANA_RPC_URL, SLOP_SOLANA_GENESIS and
 * SLOP_SOLANA_RECENT_BLOCKHASH. The output omits the RPC URL.
 */
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import anchor from "@coral-xyz/anchor";
import {
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import * as prize from "../integration/prize.mjs";

/** The binding delay every deployment fixes: 0, as on Base and Robinhood Chain. */
export const BINDING_DELAY_SECONDS = 0;
/** Solana mainnet's genesis hash. */
export const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
/** The network domain on mainnet: the `networkDomain` of the reviewed Solana escrow program in
 * packages/platform/src/chain/reviewed.ts. */
export const MAINNET_NETWORK =
  "9153d7c5242e94d5db756dc24bb60b5eca792c7bc7b9e847c05c9ce004b66a8f";
/** The fee recipient on mainnet: the Solana account of the 0xbCA4 wallet. */
export const MAINNET_FEE_RECIPIENT = "9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG";
/** Keys of the Solana escrow program (`REVIEWED_SOLANA_PROGRAMS` in reviewed.ts), none of
 * which may hold a role in the prize program. */
export const ESCROW_KEYS = Object.freeze({
  "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY": "the Solana escrow fee wallet",
  Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS:
    "the Solana escrow identity authority",
  "2tAA47aavW2mqtCAxbn21ZqLb8xZTeq8XvkRR9emduiy":
    "the Solana escrow rotation authority",
  EmMRRFhjZmr2SN5RdhV98WPnUhgJxKMoE1itSwUsU8tr:
    "the Solana escrow upgrade authority",
});
/** The log line only a rehearsal build carries (`REHEARSAL_MARKER` in the program). */
export const REHEARSAL_MARKER =
  "slop-prize rehearsal build: 60-second review and payout periods";
/** The smoke prize's deposit, in base units of the mint. */
export const SMOKE_DEPOSIT = 100n;
/** The smoke actor: an account ID no GitHub account has. */
export const SMOKE_ACTOR_ID = (1n << 64n) - 1n;
const smokeHash = (label) =>
  createHash("sha256")
    .update(`slop-prize:deployment-smoke-test:${label}`)
    .digest();
/** The two smoke picks, both to the smoke actor, sources in increasing order. */
export const SMOKE_ENTRIES = Object.freeze(
  [smokeHash("award:1"), smokeHash("award:2")]
    .sort(Buffer.compare)
    .map((sourceDigest, index) => ({
      actorId: SMOKE_ACTOR_ID,
      gross: index === 0 ? 30n : 20n,
      sourceDigest,
    })),
);
/** The claim digest of the smoke binding. */
export const SMOKE_CLAIM_DIGEST = smokeHash("claim");
/** The program's `MIN_PAYOUT_PERIOD` in its default build, in seconds. */
export const MIN_PAYOUT_PERIOD = 14 * 86_400;
const FORMAT = "solana-unsigned-legacy-transaction-v1";
const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
const idl = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../idl/slop_prize.json", import.meta.url)),
    "utf8",
  ),
);
const coder = new anchor.Program(idl, { connection: {} }).coder.accounts;

/** The finalized reads the planner makes, over JSON-RPC. */
export function rpcChain(rpcUrl) {
  const connection = new Connection(rpcUrl, "finalized");
  return {
    genesisHash: () => connection.getGenesisHash(),
    account: (address) => connection.getAccountInfo(address, "finalized"),
    now: async () =>
      connection.getBlockTime(await connection.getSlot("finalized")),
  };
}

async function clusterNow(chain) {
  const now = await chain.now();
  if (typeof now !== "number" || !Number.isSafeInteger(now) || now <= 0)
    throw new Error("Cluster time is unavailable for the finalized slot");
  return now;
}

const key = (value, name) => {
  if (typeof value !== "string") throw new Error(`${name} is missing`);
  return new PublicKey(value);
};
const nonzero = (value, name) => {
  const out = key(value, name);
  if (out.equals(PublicKey.default)) throw new Error(`${name} is the zero key`);
  return out;
};

async function cluster(input, runtime, chain) {
  if (
    typeof runtime.expectedGenesis !== "string" ||
    (await chain.genesisHash()) !== runtime.expectedGenesis
  )
    throw new Error("Wrong cluster genesis");
  if (input.programId !== prize.PROGRAM_ID.toBase58())
    throw new Error(
      "The input's program is not the address in integration/prize.mjs and the source",
    );
  const program = await chain.account(prize.PROGRAM_ID);
  if (
    !program?.executable ||
    !program.owner.equals(prize.BPF_UPGRADEABLE_LOADER) ||
    program.data.length !== 36 ||
    program.data.readUInt32LE(0) !== 2 ||
    !new PublicKey(program.data.subarray(4, 36)).equals(
      prize.addresses.programData(),
    )
  )
    throw new Error("The program is not deployed by the upgradeable loader");
  const data = await chain.account(prize.addresses.programData());
  if (
    !data?.owner.equals(prize.BPF_UPGRADEABLE_LOADER) ||
    data.data.length <= 45 ||
    data.data.readUInt32LE(0) !== 3 ||
    data.data[12] > 1
  )
    throw new Error("Invalid ProgramData");
  const authority =
    data.data[12] === 1
      ? new PublicKey(data.data.subarray(13, 45)).toBase58()
      : null;
  if (authority !== input.upgradeAuthority)
    throw new Error("Upgrade authority mismatch");
  const code = data.data.subarray(45);
  if (code.indexOf(Buffer.from(REHEARSAL_MARKER)) !== -1)
    throw new Error("The deployed program is a rehearsal build");
  if (createHash("sha256").update(code).digest("hex") !== input.codeSha256)
    throw new Error("Reviewed program digest mismatch");
  return { upgradeAuthority: authority };
}

async function decoded(chain, name, address) {
  const info = await chain.account(address);
  if (!info) return null;
  if (!info.owner.equals(prize.PROGRAM_ID))
    throw new Error(`The ${name} account is not owned by the program`);
  return coder.decode(name, info.data);
}

async function storedConfig(chain) {
  const stored = await decoded(chain, "config", prize.addresses.config());
  if (!stored) throw new Error("No Config: initialize_config has not landed");
  return stored;
}

async function tokenAccount(chain, address) {
  const info = await chain.account(address);
  return info ? unpackAccount(address, info, info.owner) : null;
}

const blockhash = (runtime) => new PublicKey(runtime.recentBlockhash).toBase58();

function unsigned(feePayer, recentBlockhash, instructions) {
  const transaction = new Transaction({ feePayer, recentBlockhash });
  for (const instruction of instructions) transaction.add(instruction);
  return transaction
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");
}

const plan = (operation, input, runtime, feePayer, signers, instructions, extra) => {
  const recentBlockhash = blockhash(runtime);
  return {
    format: FORMAT,
    programId: input.programId,
    operation,
    ...extra,
    requiredSigners: signers.map((s) => s.toBase58()),
    recentBlockhash,
    transactionBase64: unsigned(feePayer, recentBlockhash, instructions),
  };
};

function networkOf(input, genesis) {
  if (
    typeof input.network !== "string" ||
    !/^[0-9a-f]{64}$/u.test(input.network) ||
    /^0{64}$/u.test(input.network)
  )
    throw new Error("network must be 64 lowercase hex digits, not all zero");
  if (genesis === MAINNET_GENESIS && input.network !== MAINNET_NETWORK)
    throw new Error(
      "On mainnet the network domain must be the reviewed Solana escrow domain",
    );
  return input.network;
}

function configKeys(input, genesis) {
  const keys = {
    registrar: nonzero(input.registrar, "registrar"),
    identityAuthority: nonzero(input.identityAuthority, "identityAuthority"),
    splitSigner: nonzero(input.splitSigner, "splitSigner"),
    feeRecipient: nonzero(input.feeRecipient, "feeRecipient"),
  };
  if (genesis === MAINNET_GENESIS && keys.feeRecipient.toBase58() !== MAINNET_FEE_RECIPIENT)
    throw new Error(`On mainnet the fee recipient must be ${MAINNET_FEE_RECIPIENT}`);
  const values = Object.values(keys).map((k) => k.toBase58());
  if (new Set(values).size !== values.length)
    throw new Error("The four Config keys must be pairwise distinct");
  for (const [name, value] of Object.entries(keys)) {
    const escrow = ESCROW_KEYS[value.toBase58()];
    if (escrow) throw new Error(`${name} is ${escrow}`);
    if (value.toBase58() === input.upgradeAuthority)
      throw new Error(`${name} is the program's upgrade authority`);
  }
  return keys;
}

/** The unsigned `initialize_config` transaction, signed by the program's upgrade authority. */
export async function initializePlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  const { upgradeAuthority } = await cluster(input, runtime, chain);
  if (upgradeAuthority === null)
    throw new Error("The upgrade authority is removed; initialize_config can never run");
  const keys = configKeys(input, runtime.expectedGenesis);
  const network = networkOf(input, runtime.expectedGenesis);
  if (await chain.account(prize.addresses.config()))
    throw new Error("Config already exists; it is written once");
  const authority = new PublicKey(upgradeAuthority);
  return plan(
    "initialize",
    input,
    runtime,
    authority,
    [authority],
    [
      prize.initializeConfig({
        authority,
        ...keys,
        network,
        bindingDelay: BINDING_DELAY_SECONDS,
      }),
    ],
    {
      config: prize.addresses.config().toBase58(),
      registrar: keys.registrar.toBase58(),
      identityAuthority: keys.identityAuthority.toBase58(),
      splitSigner: keys.splitSigner.toBase58(),
      feeRecipient: keys.feeRecipient.toBase58(),
      network,
      bindingDelaySeconds: BINDING_DELAY_SECONDS,
    },
  );
}

async function mintFacts(chain, mint) {
  const info = await chain.account(mint);
  if (!info || !info.owner.equals(TOKEN_PROGRAM_ID))
    throw new Error("The mint is not a classic SPL Token mint");
  const state = unpackMint(mint, info, TOKEN_PROGRAM_ID);
  return {
    mint: mint.toBase58(),
    tokenProgram: TOKEN_PROGRAM_ID.toBase58(),
    decimals: state.decimals,
    supply: state.supply.toString(),
    mintAuthority: state.mintAuthority?.toBase58() ?? null,
    freezeAuthority: state.freezeAuthority?.toBase58() ?? null,
    initialized: state.isInitialized,
  };
}

/** The `set_allowed_mint` instruction allowing `mint`, for the registrar to propose and
 * execute as a Squads vault transaction. The vault also pays the AllowedMint rent. */
export async function allowMintPlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const stored = await storedConfig(chain);
  const registrar = key(input.registrar, "registrar");
  if (!stored.registrar.equals(registrar))
    throw new Error("The Config's registrar is not the input's registrar");
  const mint = key(input.mint, "mint");
  const facts = await mintFacts(chain, mint);
  if (facts.decimals !== 6)
    throw new Error("The program allows only a mint with 6 decimals");
  const allowedMint = prize.addresses.allowedMint(mint);
  const existing = await decoded(chain, "allowedMint", allowedMint);
  const instruction = prize.setAllowedMint({
    registrar,
    payer: registrar,
    mint,
    allowed: true,
  });
  const out = plan("allow-mint", input, runtime, registrar, [registrar], [instruction], {
    mintFacts: facts,
    allowedMint: allowedMint.toBase58(),
    allowedNow: existing?.allowed ?? false,
    instruction: {
      programId: instruction.programId.toBase58(),
      accounts: instruction.keys.map((k) => ({
        pubkey: k.pubkey.toBase58(),
        isSigner: k.isSigner,
        isWritable: k.isWritable,
      })),
      dataHex: instruction.data.toString("hex"),
    },
  });
  out.transactionBase58 = anchor.utils.bytes.bs58.encode(
    Buffer.from(out.transactionBase64, "base64"),
  );
  return out;
}

const pending = (k) => (k.equals(PublicKey.default) ? null : k.toBase58());

/** The program and its Config, each Config field compared with the input. `allMatch` is true
 * only when every field equals what the runbook decided and nothing is pending or frozen. */
export async function readConfig(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  const { upgradeAuthority } = await cluster(input, runtime, chain);
  const stored = await decoded(chain, "config", prize.addresses.config());
  const result = {
    programId: input.programId,
    codeSha256: input.codeSha256,
    upgradeAuthority,
    upgradeable: upgradeAuthority !== null,
    config: null,
    matches: null,
    allMatch: false,
  };
  if (stored) {
    result.config = {
      address: prize.addresses.config().toBase58(),
      registrar: stored.registrar.toBase58(),
      identityAuthority: stored.identityAuthority.toBase58(),
      splitSigner: stored.splitSigner.toBase58(),
      feeRecipient: stored.feeRecipient.toBase58(),
      network: Buffer.from(stored.network).toString("hex"),
      bindingDelaySeconds: stored.bindingDelay.toNumber(),
      frozen: stored.frozen,
      pendingRegistrar: pending(stored.pendingRegistrar),
      pendingIdentityAuthority: pending(stored.pendingIdentityAuthority),
      pendingSplitSigner: pending(stored.pendingSplitSigner),
    };
    const c = result.config;
    result.matches = {
      registrar: c.registrar === input.registrar,
      identityAuthority: c.identityAuthority === input.identityAuthority,
      splitSigner: c.splitSigner === input.splitSigner,
      feeRecipient: c.feeRecipient === input.feeRecipient,
      network: c.network === input.network,
      bindingDelaySeconds: c.bindingDelaySeconds === BINDING_DELAY_SECONDS,
      notFrozen: c.frozen === false,
      nothingPending:
        c.pendingRegistrar === null &&
        c.pendingIdentityAuthority === null &&
        c.pendingSplitSigner === null,
    };
    result.allMatch = Object.values(result.matches).every(Boolean);
  }
  if (typeof input.mint === "string") {
    const mint = new PublicKey(input.mint);
    const allowed = await decoded(
      chain,
      "allowedMint",
      prize.addresses.allowedMint(mint),
    );
    result.mint = {
      ...(await mintFacts(chain, mint)),
      allowed: allowed?.allowed ?? false,
    };
  }
  return result;
}

function smokeFields(input) {
  if (typeof input.smokeNonce !== "string" || !/^\d{1,20}$/u.test(input.smokeNonce))
    throw new Error("smokeNonce must be a decimal string");
  const owner = nonzero(input.smokeOwner, "smokeOwner");
  const mint = key(input.mint, "mint");
  const prizeId = smokeHash(`prize:${input.smokeNonce}`);
  const address = prize.addresses.prize(owner, prizeId);
  return { owner, mint, prizeId, address };
}

async function smokePrize(chain, fields) {
  const stored = await decoded(chain, "prize", fields.address);
  if (!stored) throw new Error("No smoke prize at this owner and nonce");
  if (!stored.mint.equals(fields.mint) || !("sponsorPicks" in stored.rule))
    throw new Error("The prize at this address is not the smoke prize");
  return stored;
}

/** The unsigned `create_prize` of the smoke prize and its 100-unit deposit, both by the smoke
 * owner in one transaction. */
export async function smokeCreatePlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const stored = await storedConfig(chain);
  const fields = smokeFields(input);
  const { owner, mint, prizeId, address } = fields;
  for (const name of ["registrar", "identityAuthority", "splitSigner", "feeRecipient"])
    if (stored[name].equals(owner)) throw new Error(`smokeOwner is the Config's ${name}`);
  const allowed = await decoded(chain, "allowedMint", prize.addresses.allowedMint(mint));
  if (!allowed?.allowed) throw new Error("The mint is not allowed");
  if (await chain.account(address))
    throw new Error("A prize already exists at this owner and nonce");
  const source = getAssociatedTokenAddressSync(mint, owner);
  const balance = await tokenAccount(chain, source);
  if (!balance || balance.amount < SMOKE_DEPOSIT)
    throw new Error("smokeOwner's associated token account holds less than 100 base units");
  const window = Number(input.smokeWindowSeconds ?? 120);
  if (!Number.isInteger(window) || window < 60 || window > 600)
    throw new Error("smokeWindowSeconds must be 60 to 600");
  const now = await clusterNow(chain);
  const windowStart = now;
  const windowEnd = now + window;
  const payoutDeadline = windowEnd + MIN_PAYOUT_PERIOD;
  return plan(
    "smoke-create",
    input,
    runtime,
    owner,
    [owner],
    [
      prize.createPrize({
        owner,
        mint,
        prizeId,
        windowStart,
        windowEnd,
        payoutDeadline,
        rule: "sponsorPicks",
        statedAmount: SMOKE_DEPOSIT,
      }),
      prize.deposit({ depositor: owner, prize: address, mint, source, amount: SMOKE_DEPOSIT }),
    ],
    {
      prize: address.toBase58(),
      prizeId: prizeId.toString("hex"),
      vault: prize.addresses.vault(address).toBase58(),
      clusterTime: now,
      windowStart,
      windowEnd,
      payoutDeadline,
      deposit: SMOKE_DEPOSIT.toString(),
    },
  );
}

/** One more base unit into the smoke prize from `smokeFunder`, while its window is open. */
export async function smokeDepositPlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const fields = smokeFields(input);
  const stored = await smokePrize(chain, fields);
  const now = await clusterNow(chain);
  if (now + 30 > stored.windowEnd.toNumber())
    throw new Error("Less than 30 seconds of the window are left");
  const funder = nonzero(input.smokeFunder ?? input.smokeOwner, "smokeFunder");
  const source = getAssociatedTokenAddressSync(fields.mint, funder);
  const balance = await tokenAccount(chain, source);
  if (!balance || balance.amount < 1n)
    throw new Error("smokeFunder's associated token account holds nothing");
  return plan(
    "smoke-deposit",
    input,
    runtime,
    funder,
    [funder],
    [prize.deposit({ depositor: funder, prize: fields.address, mint: fields.mint, source, amount: 1n })],
    { prize: fields.address.toBase58(), amount: "1", secondsLeft: stored.windowEnd.toNumber() - now },
  );
}

/** The unsigned `bind_wallet` of the smoke actor to `smokeWallet`. The identity authority pays
 * the fee and the rent and signs; the wallet signs to accept it. */
export async function smokeBindPlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const stored = await storedConfig(chain);
  if (stored.frozen) throw new Error("The program is frozen");
  const fields = smokeFields(input);
  await smokePrize(chain, fields);
  const wallet = nonzero(input.smokeWallet, "smokeWallet");
  const binding = await decoded(
    chain,
    "binding",
    prize.addresses.binding(fields.address, SMOKE_ACTOR_ID),
  );
  const expectedVersion = binding ? binding.latest.version.toString() : "0";
  const expiresAt = (await clusterNow(chain)) + 600;
  return plan(
    "smoke-bind",
    input,
    runtime,
    stored.identityAuthority,
    [stored.identityAuthority, wallet],
    [
      prize.bindWallet({
        identityAuthority: stored.identityAuthority,
        destination: wallet,
        prize: fields.address,
        actorId: SMOKE_ACTOR_ID,
        expectedVersion,
        claimDigest: SMOKE_CLAIM_DIGEST,
        expiresAt,
      }),
    ],
    {
      prize: fields.address.toBase58(),
      actorId: SMOKE_ACTOR_ID.toString(),
      destination: wallet.toBase58(),
      expectedVersion,
      expiresAt,
    },
  );
}

/** The unsigned `open_staging` and `stage_entries` of the two smoke picks, by the owner. */
export async function smokeStagePlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const fields = smokeFields(input);
  await smokePrize(chain, fields);
  const staging = prize.addresses.staging(fields.address, fields.owner);
  if (await chain.account(staging)) throw new Error("The owner's staging account already exists");
  return plan(
    "smoke-stage",
    input,
    runtime,
    fields.owner,
    [fields.owner],
    [
      prize.openStaging({ stager: fields.owner, prize: fields.address }),
      prize.stageEntries({ stager: fields.owner, prize: fields.address, entries: SMOKE_ENTRIES }),
    ],
    {
      prize: fields.address.toBase58(),
      staging: staging.toBase58(),
      count: SMOKE_ENTRIES.length,
      total: SMOKE_ENTRIES.reduce((sum, e) => sum + e.gross, 0n).toString(),
      root: prize.treeOf(SMOKE_ENTRIES).root.toString("hex"),
    },
  );
}

function verifies(signer, message, signature) {
  const publicKey = createPublicKey({
    key: Buffer.concat([SPKI_ED25519, signer.toBuffer()]),
    format: "der",
    type: "spki",
  });
  return verify(null, message, publicKey, signature);
}

/** Without `picksSignature`, the picks message the split signer signs for batch 1 of the
 * smoke prize. With it, once the window has ended: the Ed25519 check, `commit_picks` and
 * both award commits, in one transaction by the owner. */
export async function smokePicksPlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const stored = await storedConfig(chain);
  if (stored.frozen) throw new Error("The program is frozen");
  const fields = smokeFields(input);
  const held = await smokePrize(chain, fields);
  const staging = await decoded(
    chain,
    "staging",
    prize.addresses.staging(fields.address, fields.owner),
  );
  const tree = prize.treeOf(SMOKE_ENTRIES);
  const total = SMOKE_ENTRIES.reduce((sum, e) => sum + e.gross, 0n);
  if (
    !staging ||
    staging.count !== SMOKE_ENTRIES.length ||
    staging.total.toString() !== total.toString() ||
    !prize.stagedRoot(staging.frontier, staging.count).equals(tree.root)
  )
    throw new Error("The owner's staging account does not hold the two smoke picks");
  const batch = held.picksBatches + 1;
  const network = Buffer.from(stored.network);
  const message = prize.picksMessage({
    prize: fields.address,
    network,
    root: tree.root,
    total,
    count: SMOKE_ENTRIES.length,
    batch,
  });
  const facts = {
    prize: fields.address.toBase58(),
    batch,
    root: tree.root.toString("hex"),
    total: total.toString(),
    count: SMOKE_ENTRIES.length,
    splitSigner: stored.splitSigner.toBase58(),
    messageHex: message.toString("hex"),
  };
  if (input.picksSignature === undefined)
    return { programId: input.programId, operation: "smoke-picks-message", ...facts };
  if (typeof input.picksSignature !== "string" || !/^[0-9a-f]{128}$/u.test(input.picksSignature))
    throw new Error("picksSignature must be 128 lowercase hex digits");
  const signature = Buffer.from(input.picksSignature, "hex");
  if (!verifies(stored.splitSigner, message, signature))
    throw new Error("picksSignature is not the Config's split signer over this message");
  const now = await clusterNow(chain);
  if (now < held.windowEnd.toNumber()) throw new Error("The smoke prize's window has not ended");
  if (now >= held.payoutDeadline.toNumber()) throw new Error("The payout deadline has passed");
  return plan(
    "smoke-picks",
    input,
    runtime,
    fields.owner,
    [fields.owner],
    [
      prize.ed25519Instruction({ publicKey: stored.splitSigner, signature, message }),
      prize.commitPicks({ owner: fields.owner, prize: fields.address, batch }),
      ...SMOKE_ENTRIES.map((entry, index) =>
        prize.commitPickAward({
          payer: fields.owner,
          prize: fields.address,
          batch,
          entry,
          index,
          proof: tree.proofs[index],
        }),
      ),
    ],
    {
      ...facts,
      awards: SMOKE_ENTRIES.map((e) =>
        prize.addresses.award(fields.address, e.sourceDigest).toBase58(),
      ),
    },
  );
}

/** Both smoke payments to the bound wallet and `claim_fees` to the fee recipient's associated
 * token account, in one transaction paid for by `payer`. */
export async function smokePayPlan(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const stored = await storedConfig(chain);
  if (stored.frozen) throw new Error("The program is frozen");
  const fields = smokeFields(input);
  await smokePrize(chain, fields);
  const payer = nonzero(input.payer, "payer");
  const wallet = nonzero(input.smokeWallet, "smokeWallet");
  const binding = await decoded(
    chain,
    "binding",
    prize.addresses.binding(fields.address, SMOKE_ACTOR_ID),
  );
  if (!binding || !binding.latest.destination.equals(wallet) || binding.latest.cancelled)
    throw new Error("The smoke actor is not bound to smokeWallet");
  const now = await clusterNow(chain);
  if (now < binding.latest.activatesAt.toNumber()) throw new Error("The binding is not active yet");
  for (const entry of SMOKE_ENTRIES) {
    const award = await decoded(
      chain,
      "award",
      prize.addresses.award(fields.address, entry.sourceDigest),
    );
    if (!award || award.paid || award.reclaimed) throw new Error("A smoke award is missing or settled");
  }
  const feeAccount = getAssociatedTokenAddressSync(fields.mint, stored.feeRecipient);
  const fee = await tokenAccount(chain, feeAccount);
  if (!fee || !fee.owner.equals(stored.feeRecipient))
    throw new Error("The fee recipient's associated token account does not exist");
  const expectedVersion = binding.latest.version.toString();
  return plan(
    "smoke-pay",
    input,
    runtime,
    payer,
    [payer],
    [
      ...SMOKE_ENTRIES.map((entry) =>
        prize.pay({
          payer,
          prize: fields.address,
          sourceDigest: entry.sourceDigest,
          actorId: SMOKE_ACTOR_ID,
          mint: fields.mint,
          destination: wallet,
          expectedVersion,
        }),
      ),
      prize.claimFees({ prize: fields.address, mint: fields.mint, feeAccount }),
    ],
    {
      prize: fields.address.toBase58(),
      destination: wallet.toBase58(),
      destinationToken: getAssociatedTokenAddressSync(fields.mint, wallet).toBase58(),
      feeAccount: feeAccount.toBase58(),
      expectedVersion,
      net: SMOKE_ENTRIES.map((e) => (e.gross - prize.feeFor(e.gross)).toString()),
      fees: SMOKE_ENTRIES.map((e) => prize.feeFor(e.gross).toString()),
    },
  );
}

/** Every figure of the smoke prize after `smoke-pay`, each compared with what it must be. */
export async function smokeRead(input, runtime, chain = rpcChain(runtime.rpcUrl)) {
  await cluster(input, runtime, chain);
  const fields = smokeFields(input);
  const held = await smokePrize(chain, fields);
  const wallet = nonzero(input.smokeWallet, "smokeWallet");
  const stored = await storedConfig(chain);
  const vault = await tokenAccount(chain, prize.addresses.vault(fields.address));
  const destination = await tokenAccount(
    chain,
    getAssociatedTokenAddressSync(fields.mint, wallet),
  );
  const extra = held.totalDeposited.toString() === "101" ? 1n : 0n;
  const gross = SMOKE_ENTRIES.reduce((sum, e) => sum + e.gross, 0n);
  const fees = SMOKE_ENTRIES.reduce((sum, e) => sum + prize.feeFor(e.gross), 0n);
  const awards = [];
  for (const entry of SMOKE_ENTRIES) {
    const award = await decoded(chain, "award", prize.addresses.award(fields.address, entry.sourceDigest));
    awards.push({
      address: prize.addresses.award(fields.address, entry.sourceDigest).toBase58(),
      gross: award?.gross.toString() ?? null,
      paid: award?.paid ?? false,
    });
  }
  const actual = {
    vaultBalance: vault?.amount.toString() ?? null,
    free: held.free.toString(),
    reservedLists: held.reservedLists.toString(),
    reservedPrincipal: held.reservedPrincipal.toString(),
    reservedFees: held.reservedFees.toString(),
    accruedFees: held.accruedFees.toString(),
    totalPaid: held.totalPaid.toString(),
    totalPayoutFees: held.totalPayoutFees.toString(),
    picksBatches: held.picksBatches,
    destinationBalance: destination?.amount.toString() ?? null,
    awardsPaid: awards.every((a) => a.paid),
  };
  const expected = {
    vaultBalance: (SMOKE_DEPOSIT + extra - gross).toString(),
    free: (SMOKE_DEPOSIT + extra - gross).toString(),
    reservedLists: "0",
    reservedPrincipal: "0",
    reservedFees: "0",
    accruedFees: "0",
    totalPaid: (gross - fees).toString(),
    totalPayoutFees: fees.toString(),
    picksBatches: 1,
    destinationBalance: (gross - fees).toString(),
    awardsPaid: true,
  };
  const feeAccount = getAssociatedTokenAddressSync(fields.mint, stored.feeRecipient);
  const feeBalance = await tokenAccount(chain, feeAccount);
  return {
    prize: fields.address.toBase58(),
    feeRecipient: stored.feeRecipient.toBase58(),
    feeAccount: feeAccount.toBase58(),
    feeAccountBalance: feeBalance?.amount.toString() ?? null,
    windowEnd: held.windowEnd.toNumber(),
    payoutDeadline: held.payoutDeadline.toNumber(),
    awards,
    actual,
    expected,
    allMatch: Object.keys(expected).every((k) => actual[k] === expected[k]),
  };
}

/** Every mode, by its command-line name. */
export const MODES = Object.freeze({
  initialize: initializePlan,
  "allow-mint": allowMintPlan,
  "read-config": readConfig,
  "smoke-create": smokeCreatePlan,
  "smoke-deposit": smokeDepositPlan,
  "smoke-bind": smokeBindPlan,
  "smoke-stage": smokeStagePlan,
  "smoke-picks": smokePicksPlan,
  "smoke-pay": smokePayPlan,
  "smoke-read": smokeRead,
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, file] = process.argv.slice(2);
  if (!Object.hasOwn(MODES, mode) || !file)
    throw new Error(
      `Usage: node scripts/prize-plan.mjs ${Object.keys(MODES).join("|")} prize-input.json`,
    );
  const input = JSON.parse(readFileSync(file, "utf8"));
  const runtime = {
    rpcUrl: process.env.SLOP_SOLANA_RPC_URL,
    expectedGenesis: process.env.SLOP_SOLANA_GENESIS,
    recentBlockhash: process.env.SLOP_SOLANA_RECENT_BLOCKHASH,
  };
  const result = await MODES[mode](input, runtime);
  process.stdout.write(
    `${JSON.stringify(result, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`,
  );
}
