/** The deployable slop-prize build on a local validator with the real SPL Token, Associated
 * Token and Ed25519 programs: a sponsor-picks prize from creation to a paid award and claimed
 * fees, a split prize through proposal, objection and a second round, and the JS award tree and
 * messages against roots the program itself computes. Every instruction is built by
 * integration/prize.mjs. Local test funds and fixture keys only.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import anchor from "@coral-xyz/anchor";
import {
  createAssociatedTokenAccountIdempotent,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  mintTo,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Connection,
  Keypair,
  SYSVAR_CLOCK_PUBKEY,
  SystemProgram,
  sendAndConfirmTransaction,
  Transaction,
} from "@solana/web3.js";
import * as prize from "./prize.mjs";

const sha256 = (value) => createHash("sha256").update(value).digest();
/** A key derived from a public label. It has no value outside a local validator. */
const fixtureSeed = (label) => sha256(`slop-prize-e2e:${label}`);
const fixtureKey = (label) => Keypair.fromSeed(fixtureSeed(label));

const endpoint = new URL(process.env.ANCHOR_PROVIDER_URL ?? "");
if (
  endpoint.protocol !== "http:" ||
  !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
)
  throw new Error("The prize suite requires a local validator");
const connection = new Connection(endpoint.toString(), "confirmed");
const payer = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(
      readFileSync(process.env.ANCHOR_WALLET ?? ".local/payer.json", "utf8"),
    ),
  ),
);
const idl = JSON.parse(readFileSync("idl/slop_prize.json", "utf8"));
const program = new anchor.Program(
  idl,
  new anchor.AnchorProvider(connection, new anchor.Wallet(payer), {
    commitment: "confirmed",
  }),
);

const registrar = fixtureKey("registrar");
const identity = fixtureKey("identity-authority");
const splitSeed = fixtureSeed("split-signer");
const splitSigner = Keypair.fromSeed(splitSeed);
const feeRecipient = fixtureKey("fee-recipient");
const owner = fixtureKey("owner");
const stranger = Keypair.generate();
const network = sha256("slop-prize-e2e:network");
const PAYOUT_PERIOD = 14 * 86_400;
let mint;
let ownerTokens;

async function send(instructions, signers = []) {
  const transaction = new Transaction().add(...instructions);
  return sendAndConfirmTransaction(
    connection,
    transaction,
    [payer, ...signers],
    { commitment: "confirmed" },
  );
}

function errorText(error) {
  const logs = error?.logs ?? error?.transactionLogs ?? [];
  return `${error?.message ?? error} ${logs.join("\n")}`;
}

/** The call must fail with the program error `name`, as Anchor logs it. */
async function refuses(call, name) {
  let failure;
  try {
    await call;
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, `expected a refusal with ${name}`);
  assert.match(
    errorText(failure),
    new RegExp(`Error Code: ${name}\\. Error Number: \\d+\\.`, "u"),
  );
}

async function chainTime() {
  const info = await connection.getAccountInfo(
    SYSVAR_CLOCK_PUBKEY,
    "confirmed",
  );
  return Number(info.data.readBigInt64LE(32));
}

async function waitForChainTime(target) {
  for (let attempt = 0; attempt < 600; attempt++) {
    if ((await chainTime()) >= target) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The local cluster clock did not reach the target time");
}

const balance = async (account) =>
  (await getAccount(connection, account, "confirmed", TOKEN_PROGRAM_ID))
    .amount;
const exists = async (address) =>
  (await connection.getAccountInfo(address, "confirmed")) !== null;
const read = (name, address) =>
  program.account[name].fetch(address, "confirmed");
const amount = (value) => BigInt(value.toString());
const ata = (wallet) =>
  getAssociatedTokenAddressSync(mint, wallet, true, TOKEN_PROGRAM_ID);

async function fund(keypair, lamports = 5_000_000_000) {
  await send([
    SystemProgram.transfer({
      fromPubkey: payer.publicKey,
      toPubkey: keypair.publicKey,
      lamports,
    }),
  ]);
}

/** `count` entries with random actors and amounts and strictly increasing sources. */
function randomEntries(count, maxGross = 1_000_000) {
  return Array.from({ length: count }, (_, index) => {
    const sourceDigest = randomBytes(32);
    sourceDigest.writeUInt32BE(index + 1, 0);
    return {
      actorId: 1n + BigInt(randomBytes(6).readUIntBE(0, 6)),
      gross: 1n + BigInt(randomBytes(4).readUInt32BE(0) % maxGross),
      sourceDigest,
    };
  });
}

const total = (entries) =>
  entries.reduce((sum, entry) => sum + BigInt(entry.gross), 0n);

/** Creates a prize of `rule` whose window ends `seconds` from the chain's clock and deposits
 * `deposit` from the owner in the same transaction. */
async function newPrize(rule, deposit, seconds = 15) {
  const prizeId = randomBytes(32);
  const now = await chainTime();
  const terms = {
    windowStart: now - 60,
    windowEnd: now + seconds,
    payoutDeadline: now + seconds + PAYOUT_PERIOD,
  };
  const address = prize.addresses.prize(owner.publicKey, prizeId);
  await send(
    [
      prize.createPrize({
        owner: owner.publicKey,
        mint,
        prizeId,
        ...terms,
        rule,
        statedAmount: deposit,
      }),
      prize.deposit({
        depositor: owner.publicKey,
        prize: address,
        mint,
        source: ownerTokens,
        amount: deposit,
      }),
    ],
    [owner],
  );
  return { address, prizeId, ...terms };
}

/** Opens `stager`'s staging account for `prizeAddress` and stages `entries`, 15 a call. */
async function stage(prizeAddress, stager, entries) {
  const signers = stager.publicKey.equals(payer.publicKey) ? [] : [stager];
  await send(
    [prize.openStaging({ stager: stager.publicKey, prize: prizeAddress })],
    signers,
  );
  for (let at = 0; at < entries.length; at += 15)
    await send(
      [
        prize.stageEntries({
          stager: stager.publicKey,
          prize: prizeAddress,
          entries: entries.slice(at, at + 15),
        }),
      ],
      signers,
    );
}

/** The root the program holds for a staging account, from its frontier. */
async function onChainStagedRoot(prizeAddress, stager) {
  const staging = await read(
    "staging",
    prize.addresses.staging(prizeAddress, stager),
  );
  return prize.stagedRoot(
    staging.frontier.map((level) => Buffer.from(level)),
    staging.count,
  );
}

function attested(message) {
  return prize.ed25519Instruction({
    publicKey: splitSigner.publicKey,
    signature: prize.signMessage(splitSeed, message),
    message,
  });
}

test("the validator runs the exact deployable sBPFv3 build", async () => {
  const built = readFileSync("target/deploy/slop_prize.so");
  assert.equal(built.readUInt32LE(48), 3);
  const loaded = await connection.getAccountInfo(
    prize.addresses.programData(),
    "confirmed",
  );
  assert.ok(loaded.data.subarray(45).equals(built));
  assert.equal((await connection.getAccountInfo(prize.PROGRAM_ID)).executable, true);
});

test("fixtures and a classic SPL mint", async () => {
  for (const key of [registrar, identity, owner, stranger]) await fund(key);
  mint = await createMint(
    connection,
    payer,
    payer.publicKey,
    null,
    6,
    Keypair.generate(),
    { commitment: "confirmed" },
    TOKEN_PROGRAM_ID,
  );
  ownerTokens = await createAssociatedTokenAccountIdempotent(
    connection,
    payer,
    mint,
    owner.publicKey,
    { commitment: "confirmed" },
  );
  await mintTo(
    connection,
    payer,
    mint,
    ownerTokens,
    payer,
    1_000_000_000_000n,
    [],
    { commitment: "confirmed" },
  );
});

test("only the upgrade authority initializes the Config", async () => {
  const keys = {
    registrar: registrar.publicKey,
    identityAuthority: identity.publicKey,
    splitSigner: splitSigner.publicKey,
    feeRecipient: feeRecipient.publicKey,
    network,
    bindingDelay: 0,
  };
  await refuses(
    send(
      [prize.initializeConfig({ authority: stranger.publicKey, ...keys })],
      [stranger],
    ),
    "NotUpgradeAuthority",
  );
  await send([
    prize.initializeConfig({ authority: payer.publicKey, ...keys }),
  ]);
  const config = await read("config", prize.addresses.config());
  assert.equal(config.registrar.toBase58(), registrar.publicKey.toBase58());
  assert.equal(config.splitSigner.toBase58(), splitSigner.publicKey.toBase58());
  assert.deepEqual(Buffer.from(config.network), network);
  assert.equal(config.bindingDelay.toNumber(), 0);
  assert.equal(config.frozen, false);
  await send(
    [
      prize.setAllowedMint({
        registrar: registrar.publicKey,
        payer: payer.publicKey,
        mint,
        allowed: true,
      }),
    ],
    [registrar],
  );
  const allowed = await read("allowedMint", prize.addresses.allowedMint(mint));
  assert.equal(allowed.allowed, true);
});

test("a picks prize: deposit, bind, attested batch, three awards, one payment, fees", async () => {
  const deposited = 3_000_000n;
  const ownerBefore = await balance(ownerTokens);
  const picks = await newPrize("sponsorPicks", deposited, 30);
  const vault = prize.addresses.vault(picks.address);
  assert.equal(await balance(vault), deposited);
  assert.equal(await balance(ownerTokens), ownerBefore - deposited);
  let state = await read("prize", picks.address);
  assert.equal(amount(state.free), deposited);
  assert.equal(amount(state.totalDeposited), deposited);

  const wallet = Keypair.generate();
  const actor = 1001n;
  const claimDigest = sha256("slop-prize-e2e:claim");
  await send(
    [
      prize.bindWallet({
        identityAuthority: identity.publicKey,
        destination: wallet.publicKey,
        prize: picks.address,
        actorId: actor,
        expectedVersion: 0,
        claimDigest,
        expiresAt: (await chainTime()) + 3600,
      }),
    ],
    [identity, wallet],
  );
  const binding = await read(
    "binding",
    prize.addresses.binding(picks.address, actor),
  );
  assert.equal(binding.latest.destination.toBase58(), wallet.publicKey.toBase58());
  assert.equal(binding.latest.version.toNumber(), 1);

  const entries = [
    { actorId: actor, gross: 1_000_000n, sourceDigest: Buffer.alloc(32, 1) },
    { actorId: 1002n, gross: 700_000n, sourceDigest: Buffer.alloc(32, 2) },
    { actorId: 1003n, gross: 50_001n, sourceDigest: Buffer.alloc(32, 3) },
  ];
  const tree = prize.treeOf(entries);
  await stage(picks.address, owner, entries);
  assert.deepEqual(
    await onChainStagedRoot(picks.address, owner.publicKey),
    tree.root,
  );
  assert.ok(
    (await chainTime()) < picks.windowEnd - 10,
    "the window must still be open for the early commit",
  );
  await refuses(
    send(
      [
        attested(
          prize.picksMessage({
            prize: picks.address,
            network,
            root: tree.root,
            total: total(entries),
            count: 3,
            batch: 1,
          }),
        ),
        prize.commitPicks({ owner: owner.publicKey, prize: picks.address, batch: 1 }),
      ],
      [owner],
    ),
    "TooEarly",
  );
  await waitForChainTime(picks.windowEnd);
  const message = prize.picksMessage({
    prize: picks.address,
    network,
    root: tree.root,
    total: total(entries),
    count: 3,
    batch: 1,
  });
  await refuses(
    send(
      [
        attested(Buffer.concat([message.subarray(0, 162), Buffer.from([2])])),
        prize.commitPicks({ owner: owner.publicKey, prize: picks.address, batch: 1 }),
      ],
      [owner],
    ),
    "InvalidAttestation",
  );
  await send(
    [
      attested(message),
      prize.commitPicks({ owner: owner.publicKey, prize: picks.address, batch: 1 }),
    ],
    [owner],
  );
  const batch = await read("picksBatch", prize.addresses.batch(picks.address, 1));
  assert.deepEqual(Buffer.from(batch.root), tree.root);
  assert.equal(amount(batch.total), total(entries));
  assert.equal(batch.count, 3);
  assert.equal(
    await exists(prize.addresses.staging(picks.address, owner.publicKey)),
    false,
  );
  state = await read("prize", picks.address);
  assert.equal(amount(state.free), deposited - total(entries));
  assert.equal(amount(state.reservedLists), total(entries));

  for (const [index, entry] of entries.entries())
    await send([
      prize.commitPickAward({
        payer: payer.publicKey,
        prize: picks.address,
        batch: 1,
        entry,
        index,
        proof: tree.proofs[index],
      }),
    ]);
  const fees = entries.map((entry) => prize.feeFor(entry.gross));
  state = await read("prize", picks.address);
  assert.equal(amount(state.reservedLists), 0n);
  assert.equal(
    amount(state.reservedFees),
    fees.reduce((sum, fee) => sum + fee, 0n),
  );
  assert.equal(
    amount(state.reservedPrincipal),
    total(entries) - amount(state.reservedFees),
  );
  const award = await read(
    "award",
    prize.addresses.award(picks.address, entries[0].sourceDigest),
  );
  assert.equal(amount(award.gross), 1_000_000n);
  assert.equal(amount(award.fee), 20_000n);
  assert.equal(award.committedAt.toString(), batch.committedAt.toString());

  const destination = ata(wallet.publicKey);
  assert.equal(await exists(destination), false);
  await send([
    prize.pay({
      payer: payer.publicKey,
      prize: picks.address,
      sourceDigest: entries[0].sourceDigest,
      actorId: actor,
      mint,
      destination: wallet.publicKey,
      expectedVersion: 1,
    }),
  ]);
  assert.equal(await balance(destination), 980_000n);
  assert.equal(await balance(vault), deposited - 980_000n);
  state = await read("prize", picks.address);
  assert.equal(amount(state.totalPaid), 980_000n);
  assert.equal(amount(state.totalPayoutFees), 20_000n);
  assert.equal(amount(state.accruedFees), 20_000n);
  assert.equal(
    (await read("award", prize.addresses.award(picks.address, entries[0].sourceDigest)))
      .paid,
    true,
  );
  await refuses(
    send([
      prize.pay({
        payer: payer.publicKey,
        prize: picks.address,
        sourceDigest: entries[0].sourceDigest,
        actorId: actor,
        mint,
        destination: wallet.publicKey,
        expectedVersion: 1,
      }),
    ]),
    "InvalidInput",
  );

  const feeAccount = await createAssociatedTokenAccountIdempotent(
    connection,
    payer,
    mint,
    feeRecipient.publicKey,
    { commitment: "confirmed" },
  );
  await send([
    prize.claimFees({ prize: picks.address, mint, feeAccount }),
  ]);
  assert.equal(await balance(feeAccount), 20_000n);
  assert.equal(await balance(vault), deposited - 1_000_000n);
  state = await read("prize", picks.address);
  assert.equal(amount(state.accruedFees), 0n);
  assert.equal(
    await balance(vault),
    amount(state.free) +
      amount(state.reservedLists) +
      amount(state.reservedPrincipal) +
      amount(state.reservedFees) +
      amount(state.accruedFees),
  );
  assert.equal(await balance(ownerTokens), ownerBefore - deposited);
});

test("a split prize: 40 staged entries, a real attestation, objection, round 2, commit too early", async () => {
  const entries = randomEntries(40);
  const split = await newPrize("split", total(entries) + 1_000n);
  const tree = prize.treeOf(entries);
  await stage(split.address, payer, entries);
  assert.deepEqual(
    await onChainStagedRoot(split.address, payer.publicKey),
    tree.root,
  );
  const fields = {
    prize: split.address,
    network,
    root: tree.root,
    total: total(entries),
    count: 40,
  };
  await waitForChainTime(split.windowEnd);
  const propose = prize.proposeSplit({
    proposer: payer.publicKey,
    prize: split.address,
  });
  await send([attested(prize.splitMessage({ ...fields, round: 1 })), propose]);
  let round = await read("split", prize.addresses.split(split.address));
  assert.equal(round.round, 1);
  assert.deepEqual(Buffer.from(round.root), tree.root);
  assert.equal(amount(round.total), total(entries));
  assert.equal(round.count, 40);
  assert.equal(
    await exists(prize.addresses.staging(split.address, payer.publicKey)),
    false,
  );

  await refuses(
    send(
      [prize.objectSplit({ owner: stranger.publicKey, prize: split.address })],
      [stranger],
    ),
    "Unauthorized",
  );
  await send(
    [prize.objectSplit({ owner: owner.publicKey, prize: split.address })],
    [owner],
  );
  round = await read("split", prize.addresses.split(split.address));
  assert.equal(round.objected, true);
  assert.equal((await read("prize", split.address)).objectionUsed, true);

  await stage(split.address, payer, entries);
  await refuses(
    send([attested(prize.splitMessage({ ...fields, round: 1 })), propose]),
    "InvalidAttestation",
  );
  await send([attested(prize.splitMessage({ ...fields, round: 2 })), propose]);
  round = await read("split", prize.addresses.split(split.address));
  assert.equal(round.round, 2);
  assert.equal(round.objected, false);
  await refuses(
    send([prize.commitSplit({ prize: split.address })]),
    "SplitPending",
  );
  const state = await read("prize", split.address);
  assert.equal(amount(state.free), total(entries) + 1_000n);
  assert.equal(amount(state.reservedLists), 0n);
});

test("the JS tree and messages equal what the program computes and accepts for 1 to 500 entries", async () => {
  const sizes = [1, 2, 3, 7, 50, 500];
  const lists = sizes.map((size) => randomEntries(size));
  const prizes = [];
  for (const entries of lists)
    prizes.push(await newPrize("split", total(entries), 10));
  for (const [index, entries] of lists.entries())
    await stage(prizes[index].address, payer, entries);
  await waitForChainTime(Math.max(...prizes.map((p) => p.windowEnd)));
  for (const [index, entries] of lists.entries()) {
    const { address } = prizes[index];
    const tree = prize.treeOf(entries);
    assert.deepEqual(
      await onChainStagedRoot(address, payer.publicKey),
      tree.root,
      `${entries.length} entries`,
    );
    await send([
      attested(
        prize.splitMessage({
          prize: address,
          network,
          root: tree.root,
          total: total(entries),
          count: entries.length,
          round: 1,
        }),
      ),
      prize.proposeSplit({ proposer: payer.publicKey, prize: address }),
    ]);
    const round = await read("split", prize.addresses.split(address));
    assert.deepEqual(Buffer.from(round.root), tree.root);
    assert.equal(round.count, entries.length);
  }

  const entries = randomEntries(50);
  const tree = prize.treeOf(entries);
  const picks = await newPrize("sponsorPicks", total(entries));
  await stage(picks.address, owner, entries);
  await waitForChainTime(picks.windowEnd);
  await send(
    [
      attested(
        prize.picksMessage({
          prize: picks.address,
          network,
          root: tree.root,
          total: total(entries),
          count: 50,
          batch: 1,
        }),
      ),
      prize.commitPicks({ owner: owner.publicKey, prize: picks.address, batch: 1 }),
    ],
    [owner],
  );
  for (const index of [0, 1, 24, 31, 48, 49])
    await send([
      prize.commitPickAward({
        payer: payer.publicKey,
        prize: picks.address,
        batch: 1,
        entry: entries[index],
        index,
        proof: tree.proofs[index],
      }),
    ]);
  await refuses(
    send([
      prize.commitPickAward({
        payer: payer.publicKey,
        prize: picks.address,
        batch: 1,
        entry: entries[2],
        index: 3,
        proof: tree.proofs[2],
      }),
    ]),
    "InvalidProof",
  );
  const batch = await read("picksBatch", prize.addresses.batch(picks.address, 1));
  assert.equal(
    amount(batch.awarded),
    [0, 1, 24, 31, 48, 49].reduce(
      (sum, index) => sum + BigInt(entries[index].gross),
      0n,
    ),
  );
});
