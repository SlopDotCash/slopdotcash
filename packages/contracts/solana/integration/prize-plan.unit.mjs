/** The deployment planner (scripts/prize-plan.mjs) against a fake finalized cluster: every
 * transaction it prints carries exactly the instructions the builders of prize.mjs make, and
 * every refusal the runbook relies on fires. Runs with `node --test`; no validator. */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import anchor from "@coral-xyz/anchor";
import {
  ACCOUNT_SIZE,
  AccountLayout,
  getAssociatedTokenAddressSync,
  MINT_SIZE,
  MintLayout,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import * as plan from "../scripts/prize-plan.mjs";
import * as prize from "./prize.mjs";

const idl = JSON.parse(
  readFileSync(fileURLToPath(new URL("../idl/slop_prize.json", import.meta.url)), "utf8"),
);
const coder = new anchor.Program(idl, { connection: {} }).coder.accounts;
const BN = (value) => new anchor.BN(value.toString());
const zero = () => Array(32).fill(0);
const DEVNET = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const NOW = 1_800_000_000;
const BLOCKHASH = Keypair.generate().publicKey.toBase58();
const seedOf = () => randomBytes(32);
const keyOf = (seed) => Keypair.fromSeed(seed).publicKey;

function world({ code = randomBytes(200), authority = Keypair.generate().publicKey } = {}) {
  const accounts = new Map();
  const put = (address, owner, data, executable = false) =>
    accounts.set(address.toBase58(), { owner, data, executable, lamports: 1 });
  const programData = Buffer.alloc(45 + code.length);
  programData.writeUInt32LE(3, 0);
  if (authority) {
    programData[12] = 1;
    authority.toBuffer().copy(programData, 13);
  }
  code.copy(programData, 45);
  const pointer = Buffer.alloc(36);
  pointer.writeUInt32LE(2, 0);
  prize.addresses.programData().toBuffer().copy(pointer, 4);
  put(prize.PROGRAM_ID, prize.BPF_UPGRADEABLE_LOADER, pointer, true);
  put(prize.addresses.programData(), prize.BPF_UPGRADEABLE_LOADER, programData);
  const w = {
    accounts,
    put,
    now: NOW,
    genesis: DEVNET,
    chain: {
      genesisHash: async () => w.genesis,
      account: async (address) => accounts.get(new PublicKey(address).toBase58()) ?? null,
      now: async () => w.now,
    },
    async record(name, address, fields) {
      put(address, prize.PROGRAM_ID, await coder.encode(name, fields));
    },
    mint(address, { decimals = 6, freezeAuthority = null } = {}) {
      const data = Buffer.alloc(MINT_SIZE);
      MintLayout.encode(
        {
          mintAuthorityOption: 0,
          mintAuthority: PublicKey.default,
          supply: 1_000_000n,
          decimals,
          isInitialized: true,
          freezeAuthorityOption: freezeAuthority ? 1 : 0,
          freezeAuthority: freezeAuthority ?? PublicKey.default,
        },
        data,
      );
      put(address, TOKEN_PROGRAM_ID, data);
    },
    token(address, mint, owner, amount) {
      const data = Buffer.alloc(ACCOUNT_SIZE);
      AccountLayout.encode(
        {
          mint,
          owner,
          amount,
          delegateOption: 0,
          delegate: PublicKey.default,
          state: 1,
          isNativeOption: 0,
          isNative: 0n,
          delegatedAmount: 0n,
          closeAuthorityOption: 0,
          closeAuthority: PublicKey.default,
        },
        data,
      );
      put(address, TOKEN_PROGRAM_ID, data);
    },
  };
  return w;
}

function deployment() {
  const code = randomBytes(300);
  const upgrade = Keypair.generate().publicKey;
  const splitSeed = seedOf();
  const input = {
    programId: prize.PROGRAM_ID.toBase58(),
    upgradeAuthority: upgrade.toBase58(),
    codeSha256: createHash("sha256").update(code).digest("hex"),
    registrar: Keypair.generate().publicKey.toBase58(),
    identityAuthority: Keypair.generate().publicKey.toBase58(),
    splitSigner: keyOf(splitSeed).toBase58(),
    feeRecipient: "9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG",
    network: "ab".repeat(32),
    mint: Keypair.generate().publicKey.toBase58(),
    smokeOwner: Keypair.generate().publicKey.toBase58(),
    smokeWallet: Keypair.generate().publicKey.toBase58(),
    payer: Keypair.generate().publicKey.toBase58(),
    smokeNonce: "1",
  };
  const w = world({ code, authority: upgrade });
  return { w, input, splitSeed, runtime: () => ({ expectedGenesis: w.genesis, recentBlockhash: BLOCKHASH }) };
}

async function withConfig(d, overrides = {}) {
  const k = (name) => new PublicKey(d.input[name]);
  await d.w.record("config", prize.addresses.config(), {
    registrar: k("registrar"),
    identityAuthority: k("identityAuthority"),
    splitSigner: k("splitSigner"),
    feeRecipient: k("feeRecipient"),
    network: [...Buffer.from(d.input.network, "hex")],
    bindingDelay: BN(0),
    frozen: false,
    pendingRegistrar: PublicKey.default,
    pendingIdentityAuthority: PublicKey.default,
    pendingSplitSigner: PublicKey.default,
    registrarAt: BN(0),
    identityAuthorityAt: BN(0),
    splitSignerAt: BN(0),
    bump: 255,
    ...overrides,
  });
  const mint = new PublicKey(d.input.mint);
  d.w.mint(mint, { freezeAuthority: Keypair.generate().publicKey });
  await d.w.record("allowedMint", prize.addresses.allowedMint(mint), { mint, allowed: true, bump: 255 });
}

const smokePrize = (d) =>
  prize.addresses.prize(
    d.input.smokeOwner,
    createHash("sha256").update(`slop-prize:deployment-smoke-test:prize:${d.input.smokeNonce}`).digest(),
  );

async function withPrize(d, fields = {}) {
  const address = smokePrize(d);
  await d.w.record("prize", address, {
    owner: new PublicKey(d.input.smokeOwner),
    prizeId: zero(),
    mint: new PublicKey(d.input.mint),
    rule: { sponsorPicks: {} },
    windowStart: BN(NOW - 200),
    windowEnd: BN(NOW - 60),
    payoutDeadline: BN(NOW - 60 + 14 * 86_400),
    statedAmount: BN(100),
    free: BN(100),
    reservedLists: BN(0),
    reservedPrincipal: BN(0),
    reservedFees: BN(0),
    accruedFees: BN(0),
    totalDeposited: BN(100),
    totalPaid: BN(0),
    totalPayoutFees: BN(0),
    totalWithdrawn: BN(0),
    totalWithdrawalFees: BN(0),
    picksBatches: 0,
    lastPickSource: zero(),
    objectionUsed: false,
    bump: 255,
    vaultBump: 255,
    ...fields,
  });
  return address;
}

function expectTransaction(out, feePayer, instructions) {
  assert.equal(out.recentBlockhash, BLOCKHASH);
  const got = Transaction.from(Buffer.from(out.transactionBase64, "base64"));
  assert.ok(got.signatures.every((s) => s.signature === null));
  const want = new Transaction({ feePayer: new PublicKey(feePayer), recentBlockhash: BLOCKHASH });
  for (const i of instructions) want.add(i);
  assert.deepEqual(got.serializeMessage(), want.serializeMessage());
}

test("initialize prints exactly initialize_config with binding delay 0 for the upgrade authority", async () => {
  const d = deployment();
  const out = await plan.initializePlan(d.input, d.runtime(), d.w.chain);
  expectTransaction(out, d.input.upgradeAuthority, [
    prize.initializeConfig({
      authority: d.input.upgradeAuthority,
      registrar: d.input.registrar,
      identityAuthority: d.input.identityAuthority,
      splitSigner: d.input.splitSigner,
      feeRecipient: d.input.feeRecipient,
      network: d.input.network,
      bindingDelay: 0,
    }),
  ]);
  assert.deepEqual(out.requiredSigners, [d.input.upgradeAuthority]);
  assert.equal(out.bindingDelaySeconds, 0);
});

test("initialize refuses a wrong cluster, program, authority or rehearsal build", async () => {
  const d = deployment();
  d.w.genesis = "11111111111111111111111111111111";
  await assert.rejects(plan.initializePlan(d.input, { ...d.runtime(), expectedGenesis: DEVNET }, d.w.chain), /Wrong cluster genesis/);
  const e = deployment();
  await assert.rejects(plan.initializePlan({ ...e.input, codeSha256: "00".repeat(32) }, e.runtime(), e.w.chain), /digest mismatch/);
  await assert.rejects(plan.initializePlan({ ...e.input, upgradeAuthority: Keypair.generate().publicKey.toBase58() }, e.runtime(), e.w.chain), /Upgrade authority mismatch/);
  await assert.rejects(plan.initializePlan({ ...e.input, programId: Keypair.generate().publicKey.toBase58() }, e.runtime(), e.w.chain), /not the address/);
  const code = Buffer.concat([randomBytes(50), Buffer.from(plan.REHEARSAL_MARKER), randomBytes(50)]);
  const upgrade = Keypair.generate().publicKey;
  const r = world({ code, authority: upgrade });
  const input = { ...e.input, upgradeAuthority: upgrade.toBase58(), codeSha256: createHash("sha256").update(code).digest("hex") };
  await assert.rejects(plan.initializePlan(input, { expectedGenesis: DEVNET, recentBlockhash: BLOCKHASH }, r.chain), /rehearsal build/);
  const gone = world({ code: randomBytes(10), authority: null });
  const none = { ...e.input, upgradeAuthority: null, codeSha256: createHash("sha256").update(gone.accounts.get(prize.addresses.programData().toBase58()).data.subarray(45)).digest("hex") };
  await assert.rejects(plan.initializePlan(none, { expectedGenesis: DEVNET, recentBlockhash: BLOCKHASH }, gone.chain), /upgrade authority is removed/);
});

test("initialize refuses escrow keys, repeated keys, the upgrade authority and a wrong mainnet domain", async () => {
  const d = deployment();
  const refuse = (change, pattern) => assert.rejects(plan.initializePlan({ ...d.input, ...change }, d.runtime(), d.w.chain), pattern);
  await refuse({ feeRecipient: "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY" }, /escrow fee wallet/);
  await refuse({ identityAuthority: "Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS" }, /escrow identity authority/);
  await refuse({ splitSigner: "Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS" }, /escrow identity authority/);
  await refuse({ splitSigner: d.input.identityAuthority }, /pairwise distinct/);
  await refuse({ registrar: d.input.upgradeAuthority }, /upgrade authority/);
  await refuse({ registrar: PublicKey.default.toBase58() }, /zero key/);
  await refuse({ network: "00".repeat(32) }, /not all zero/);
  d.w.genesis = plan.MAINNET_GENESIS;
  await assert.rejects(plan.initializePlan(d.input, { expectedGenesis: plan.MAINNET_GENESIS, recentBlockhash: BLOCKHASH }, d.w.chain), /reviewed Solana escrow domain/);
  await assert.rejects(plan.initializePlan({ ...d.input, network: plan.MAINNET_NETWORK, feeRecipient: Keypair.generate().publicKey.toBase58() }, { expectedGenesis: plan.MAINNET_GENESIS, recentBlockhash: BLOCKHASH }, d.w.chain), /fee recipient must be 9G6ipHDL/);
  d.w.genesis = DEVNET;
  const devnet = await plan.initializePlan({ ...d.input, feeRecipient: Keypair.generate().publicKey.toBase58() }, d.runtime(), d.w.chain);
  assert.notEqual(devnet.feeRecipient, plan.MAINNET_FEE_RECIPIENT);
  d.w.genesis = plan.MAINNET_GENESIS;
  const out = await plan.initializePlan({ ...d.input, network: plan.MAINNET_NETWORK }, { expectedGenesis: plan.MAINNET_GENESIS, recentBlockhash: BLOCKHASH }, d.w.chain);
  assert.equal(out.feeRecipient, plan.MAINNET_FEE_RECIPIENT);
  assert.equal(out.network, plan.MAINNET_NETWORK);
  await withConfig(d);
  await assert.rejects(plan.initializePlan({ ...d.input, network: plan.MAINNET_NETWORK }, { expectedGenesis: plan.MAINNET_GENESIS, recentBlockhash: BLOCKHASH }, d.w.chain), /already exists/);
});

test("allow-mint prints set_allowed_mint with the registrar as signer and rent payer, and the mint's facts", async () => {
  const d = deployment();
  await withConfig(d);
  const out = await plan.allowMintPlan(d.input, d.runtime(), d.w.chain);
  const instruction = prize.setAllowedMint({ registrar: d.input.registrar, payer: d.input.registrar, mint: d.input.mint, allowed: true });
  expectTransaction(out, d.input.registrar, [instruction]);
  assert.deepEqual(Buffer.from(anchor.utils.bytes.bs58.decode(out.transactionBase58)), Buffer.from(out.transactionBase64, "base64"));
  assert.equal(out.instruction.dataHex, instruction.data.toString("hex"));
  assert.deepEqual(out.instruction.accounts.map((a) => a.pubkey), instruction.keys.map((k) => k.pubkey.toBase58()));
  assert.equal(out.mintFacts.decimals, 6);
  assert.equal(out.mintFacts.supply, "1000000");
  assert.equal(out.mintFacts.mintAuthority, null);
  assert.ok(out.mintFacts.freezeAuthority);
  assert.equal(out.allowedNow, true);
  await assert.rejects(plan.allowMintPlan({ ...d.input, registrar: d.input.splitSigner }, d.runtime(), d.w.chain), /registrar is not/);
  d.w.mint(new PublicKey(d.input.mint), { decimals: 9 });
  await assert.rejects(plan.allowMintPlan(d.input, d.runtime(), d.w.chain), /6 decimals/);
  d.w.put(new PublicKey(d.input.mint), Keypair.generate().publicKey, Buffer.alloc(82));
  await assert.rejects(plan.allowMintPlan(d.input, d.runtime(), d.w.chain), /classic SPL Token mint/);
});

test("read-config compares every Config field and flags each mismatch", async () => {
  const d = deployment();
  const empty = await plan.readConfig({ ...d.input, mint: undefined }, d.runtime(), d.w.chain);
  assert.equal(empty.config, null);
  assert.equal(empty.allMatch, false);
  await withConfig(d);
  const out = await plan.readConfig(d.input, d.runtime(), d.w.chain);
  assert.equal(out.allMatch, true);
  assert.equal(out.upgradeable, true);
  assert.equal(out.config.feeRecipient, d.input.feeRecipient);
  assert.equal(out.mint.allowed, true);
  const wrong = await plan.readConfig({ ...d.input, feeRecipient: Keypair.generate().publicKey.toBase58() }, d.runtime(), d.w.chain);
  assert.equal(wrong.allMatch, false);
  assert.equal(wrong.matches.feeRecipient, false);
  await withConfig(d, { pendingSplitSigner: Keypair.generate().publicKey });
  const pending = await plan.readConfig(d.input, d.runtime(), d.w.chain);
  assert.equal(pending.matches.nothingPending, false);
  assert.equal(pending.allMatch, false);
});

test("smoke-create prints create_prize and the 100-unit deposit with a window from the cluster's time", async () => {
  const d = deployment();
  await withConfig(d);
  const owner = new PublicKey(d.input.smokeOwner);
  const mint = new PublicKey(d.input.mint);
  const source = getAssociatedTokenAddressSync(mint, owner);
  d.w.token(source, mint, owner, 99n);
  await assert.rejects(plan.smokeCreatePlan(d.input, d.runtime(), d.w.chain), /less than 100/);
  d.w.token(source, mint, owner, 100n);
  d.w.now = null;
  await assert.rejects(plan.smokeCreatePlan(d.input, d.runtime(), d.w.chain), /Cluster time is unavailable/);
  d.w.now = NOW;
  const out = await plan.smokeCreatePlan(d.input, d.runtime(), d.w.chain);
  const prizeId = createHash("sha256").update("slop-prize:deployment-smoke-test:prize:1").digest();
  const address = prize.addresses.prize(owner, prizeId);
  expectTransaction(out, owner, [
    prize.createPrize({ owner, mint, prizeId, windowStart: NOW, windowEnd: NOW + 120, payoutDeadline: NOW + 120 + 14 * 86_400, rule: "sponsorPicks", statedAmount: 100 }),
    prize.deposit({ depositor: owner, prize: address, mint, source, amount: 100 }),
  ]);
  assert.equal(out.prize, address.toBase58());
  await assert.rejects(plan.smokeCreatePlan({ ...d.input, smokeWindowSeconds: 30 }, d.runtime(), d.w.chain), /60 to 600/);
  await assert.rejects(plan.smokeCreatePlan({ ...d.input, smokeOwner: d.input.registrar }, d.runtime(), d.w.chain), /Config's registrar/);
  await withPrize(d);
  await assert.rejects(plan.smokeCreatePlan(d.input, d.runtime(), d.w.chain), /already exists/);
});

test("smoke-deposit prints a one-unit deposit only while the window is open", async () => {
  const d = deployment();
  await withConfig(d);
  const address = await withPrize(d, { windowEnd: BN(NOW + 100) });
  const funder = Keypair.generate().publicKey;
  const mint = new PublicKey(d.input.mint);
  const source = getAssociatedTokenAddressSync(mint, funder);
  d.w.token(source, mint, funder, 5n);
  const input = { ...d.input, smokeFunder: funder.toBase58() };
  const out = await plan.smokeDepositPlan(input, d.runtime(), d.w.chain);
  expectTransaction(out, funder, [prize.deposit({ depositor: funder, prize: address, mint, source, amount: 1 })]);
  d.w.now = NOW + 80;
  await assert.rejects(plan.smokeDepositPlan(input, d.runtime(), d.w.chain), /30 seconds/);
});

test("smoke-bind prints bind_wallet for the identity authority and the wallet at the chain's version", async () => {
  const d = deployment();
  await withConfig(d);
  const address = await withPrize(d);
  const out = await plan.smokeBindPlan(d.input, d.runtime(), d.w.chain);
  const args = { identityAuthority: d.input.identityAuthority, destination: d.input.smokeWallet, prize: address, actorId: plan.SMOKE_ACTOR_ID, claimDigest: plan.SMOKE_CLAIM_DIGEST, expiresAt: NOW + 600 };
  expectTransaction(out, d.input.identityAuthority, [prize.bindWallet({ ...args, expectedVersion: 0 })]);
  assert.deepEqual(out.requiredSigners, [d.input.identityAuthority, d.input.smokeWallet]);
  const slot = (version) => ({ destination: new PublicKey(d.input.smokeWallet), version: BN(version), claimDigest: [...plan.SMOKE_CLAIM_DIGEST], activatesAt: BN(NOW - 10), cancelled: false });
  const empty = { destination: PublicKey.default, version: BN(0), claimDigest: zero(), activatesAt: BN(0), cancelled: false };
  await d.w.record("binding", prize.addresses.binding(address, plan.SMOKE_ACTOR_ID), { prize: address, actorId: BN(plan.SMOKE_ACTOR_ID), latest: slot(1), prior: empty, paidVersion: BN(0), cancelCount: 0, bump: 255 });
  const again = await plan.smokeBindPlan(d.input, d.runtime(), d.w.chain);
  expectTransaction(again, d.input.identityAuthority, [prize.bindWallet({ ...args, expectedVersion: 1 })]);
  await withConfig(d, { frozen: true });
  await assert.rejects(plan.smokeBindPlan(d.input, d.runtime(), d.w.chain), /frozen/);
});

function stagingFrontier() {
  const leaves = plan.SMOKE_ENTRIES.map(prize.leaf);
  const frontier = Array.from({ length: prize.LEVELS }, zero);
  frontier[0] = [...leaves[0]];
  frontier[1] = [...prize.node(leaves[0], leaves[1])];
  return frontier;
}

async function withStaging(d, address) {
  const owner = new PublicKey(d.input.smokeOwner);
  await d.w.record("staging", prize.addresses.staging(address, owner), {
    prize: address,
    stager: owner,
    count: 2,
    total: BN(50),
    firstSource: [...plan.SMOKE_ENTRIES[0].sourceDigest],
    lastSource: [...plan.SMOKE_ENTRIES[1].sourceDigest],
    frontier: stagingFrontier(),
    bump: 255,
  });
}

test("smoke-stage prints open_staging and stage_entries of the two smoke picks", async () => {
  const d = deployment();
  await withConfig(d);
  const address = await withPrize(d);
  const out = await plan.smokeStagePlan(d.input, d.runtime(), d.w.chain);
  expectTransaction(out, d.input.smokeOwner, [
    prize.openStaging({ stager: d.input.smokeOwner, prize: address }),
    prize.stageEntries({ stager: d.input.smokeOwner, prize: address, entries: plan.SMOKE_ENTRIES }),
  ]);
  assert.ok(plan.SMOKE_ENTRIES[0].sourceDigest.compare(plan.SMOKE_ENTRIES[1].sourceDigest) < 0);
  assert.equal(out.total, "50");
  await withStaging(d, address);
  assert.equal(prize.stagedRoot(stagingFrontier(), 2).toString("hex"), out.root);
  await assert.rejects(plan.smokeStagePlan(d.input, d.runtime(), d.w.chain), /already exists/);
});

test("smoke-picks prints the message, then the attested commit and both award commits", async () => {
  const d = deployment();
  await withConfig(d);
  const address = await withPrize(d);
  await assert.rejects(plan.smokePicksPlan(d.input, d.runtime(), d.w.chain), /does not hold the two smoke picks/);
  await withStaging(d, address);
  const tree = prize.treeOf(plan.SMOKE_ENTRIES);
  const message = prize.picksMessage({ prize: address, network: d.input.network, root: tree.root, total: 50, count: 2, batch: 1 });
  const first = await plan.smokePicksPlan(d.input, d.runtime(), d.w.chain);
  assert.equal(first.messageHex, message.toString("hex"));
  assert.equal(first.transactionBase64, undefined);
  const signature = prize.signMessage(d.splitSeed, message);
  const input = { ...d.input, picksSignature: signature.toString("hex") };
  const out = await plan.smokePicksPlan(input, d.runtime(), d.w.chain);
  expectTransaction(out, d.input.smokeOwner, [
    prize.ed25519Instruction({ publicKey: d.input.splitSigner, signature, message }),
    prize.commitPicks({ owner: d.input.smokeOwner, prize: address, batch: 1 }),
    ...plan.SMOKE_ENTRIES.map((entry, index) => prize.commitPickAward({ payer: d.input.smokeOwner, prize: address, batch: 1, entry, index, proof: tree.proofs[index] })),
  ]);
  assert.ok(Transaction.from(Buffer.from(out.transactionBase64, "base64")).serialize({ requireAllSignatures: false }).length <= 1232);
  const other = prize.signMessage(seedOf(), message).toString("hex");
  await assert.rejects(plan.smokePicksPlan({ ...d.input, picksSignature: other }, d.runtime(), d.w.chain), /not the Config's split signer/);
  await withPrize(d, { windowEnd: BN(NOW + 10) });
  await assert.rejects(plan.smokePicksPlan(input, d.runtime(), d.w.chain), /has not ended/);
});

async function withAwards(d, address, paid) {
  for (const entry of plan.SMOKE_ENTRIES)
    await d.w.record("award", prize.addresses.award(address, entry.sourceDigest), {
      prize: address,
      sourceDigest: [...entry.sourceDigest],
      actorId: BN(plan.SMOKE_ACTOR_ID),
      gross: BN(entry.gross),
      fee: BN(prize.feeFor(entry.gross)),
      committedAt: BN(NOW - 30),
      paid,
      reclaimed: false,
      bump: 255,
    });
  const slot = { destination: new PublicKey(d.input.smokeWallet), version: BN(1), claimDigest: [...plan.SMOKE_CLAIM_DIGEST], activatesAt: BN(NOW - 100), cancelled: false };
  const empty = { destination: PublicKey.default, version: BN(0), claimDigest: zero(), activatesAt: BN(0), cancelled: false };
  await d.w.record("binding", prize.addresses.binding(address, plan.SMOKE_ACTOR_ID), { prize: address, actorId: BN(plan.SMOKE_ACTOR_ID), latest: slot, prior: empty, paidVersion: BN(paid ? 1 : 0), cancelCount: 0, bump: 255 });
}

test("smoke-pay prints both payments and claim_fees to the fee recipient's account", async () => {
  const d = deployment();
  await withConfig(d);
  const address = await withPrize(d);
  await withAwards(d, address, false);
  const mint = new PublicKey(d.input.mint);
  const feeAccount = getAssociatedTokenAddressSync(mint, new PublicKey(d.input.feeRecipient));
  await assert.rejects(plan.smokePayPlan(d.input, d.runtime(), d.w.chain), /fee recipient's associated token account/);
  d.w.token(feeAccount, mint, new PublicKey(d.input.feeRecipient), 0n);
  const out = await plan.smokePayPlan(d.input, d.runtime(), d.w.chain);
  expectTransaction(out, d.input.payer, [
    ...plan.SMOKE_ENTRIES.map((entry) => prize.pay({ payer: d.input.payer, prize: address, sourceDigest: entry.sourceDigest, actorId: plan.SMOKE_ACTOR_ID, mint, destination: d.input.smokeWallet, expectedVersion: 1 })),
    prize.claimFees({ prize: address, mint, feeAccount }),
  ]);
  assert.deepEqual(out.net, ["29", "19"]);
  assert.deepEqual(out.fees, ["1", "1"]);
  assert.ok(Transaction.from(Buffer.from(out.transactionBase64, "base64")).serialize({ requireAllSignatures: false }).length <= 1232);
  await assert.rejects(plan.smokePayPlan({ ...d.input, smokeWallet: Keypair.generate().publicKey.toBase58() }, d.runtime(), d.w.chain), /not bound to smokeWallet/);
});

test("smoke-read passes only when every balance and record is what the smoke test leaves", async () => {
  const d = deployment();
  await withConfig(d);
  const address = await withPrize(d, { free: BN(50), picksBatches: 1, totalPaid: BN(48), totalPayoutFees: BN(2) });
  await withAwards(d, address, true);
  const mint = new PublicKey(d.input.mint);
  d.w.token(prize.addresses.vault(address), mint, address, 50n);
  d.w.token(getAssociatedTokenAddressSync(mint, new PublicKey(d.input.smokeWallet)), mint, new PublicKey(d.input.smokeWallet), 48n);
  const out = await plan.smokeRead(d.input, d.runtime(), d.w.chain);
  assert.deepEqual(out.actual, out.expected);
  assert.equal(out.allMatch, true);
  d.w.token(prize.addresses.vault(address), mint, address, 51n);
  assert.equal((await plan.smokeRead(d.input, d.runtime(), d.w.chain)).allMatch, false);
});

test("the planner's pinned values are the reviewed record's and the program's", () => {
  const reviewed = readFileSync(fileURLToPath(new URL("../../../platform/src/chain/reviewed.ts", import.meta.url)), "utf8");
  assert.ok(reviewed.includes(`networkDomain: "${plan.MAINNET_NETWORK}"`));
  for (const address of Object.keys(plan.ESCROW_KEYS)) assert.ok(reviewed.includes(`"${address}"`), address);
  const lib = readFileSync(fileURLToPath(new URL("../programs/slop-prize/src/lib.rs", import.meta.url)), "utf8");
  assert.ok(/pub const REHEARSAL_MARKER: &str =\s+"([^"]+)";/u.exec(lib)?.[1] === plan.REHEARSAL_MARKER);
  assert.equal(plan.BINDING_DELAY_SECONDS, 0);
  const constant = (name) => Number(new RegExp(`#\\[cfg\\(not\\(feature = "rehearsal"\\)\\)\\]\\s*pub const ${name}: i64 = ([0-9_ *]+);`, "u").exec(lib)?.[1].replaceAll("_", "").split("*").reduce((a, b) => a * Number(b), 1));
  assert.equal(constant("MIN_PAYOUT_PERIOD"), plan.MIN_PAYOUT_PERIOD);
  assert.deepEqual(Object.keys(plan.MODES), ["initialize", "allow-mint", "read-config", "smoke-create", "smoke-deposit", "smoke-bind", "smoke-stage", "smoke-picks", "smoke-pay", "smoke-read"]);
});
