/** Cross-checks of integration/prize.mjs that need no validator: the award tree, the frontier
 * root, the attestation messages, the Ed25519 instruction and every instruction builder against
 * fixtures the program's own Rust code writes (programs/slop-prize/tests/js_fixtures.rs, which
 * also fails when a committed fixture is stale), and the builders against the committed IDL.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import * as prize from "./prize.mjs";

const read = (name) =>
  JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const trees = read("./fixtures/prize-tree.json");
const { messages, ed25519 } = read("./fixtures/prize-messages.json");
const instructions = read("./fixtures/prize-instructions.json");
const idl = read("../idl/slop_prize.json");

test("the tree fixtures cover 1, 2, 3, 7, 50 and 500 entries", () => {
  assert.deepEqual(
    trees.map((tree) => tree.count),
    [1, 2, 3, 7, 50, 500],
  );
});

for (const fixture of trees) {
  test(`treeOf gives the program's leaves, root and proofs for ${fixture.count} entries`, () => {
    const { leaves, root, proofs } = prize.treeOf(fixture.entries);
    assert.deepEqual(leaves.map(hex), fixture.leaves);
    assert.equal(hex(root), fixture.root);
    assert.ok(fixture.proofs.length > 0);
    for (const { index, proof } of fixture.proofs)
      assert.deepEqual(proofs[index].map(hex), proof, `proof ${index}`);
    assert.equal(
      hex(prize.stagedRoot(fixture.frontier, fixture.count)),
      fixture.root,
    );
  });
}

test("treeOf refuses an empty list and stagedRoot of nothing is null", () => {
  assert.throws(() => prize.treeOf([]));
  assert.equal(
    prize.stagedRoot(Array(prize.LEVELS).fill(Buffer.alloc(32)), 0),
    null,
  );
});

test("split and picks messages equal the program's bytes", () => {
  assert.equal(messages.length, 4);
  for (const m of messages) {
    const fields = {
      prize: m.prize,
      network: m.network,
      root: m.root,
      total: m.total,
      count: m.count,
    };
    const bytes =
      m.kind === "split"
        ? prize.splitMessage({ ...fields, round: m.number })
        : prize.picksMessage({ ...fields, batch: m.number });
    assert.equal(bytes.length, 163);
    assert.equal(hex(bytes), m.message);
  }
});

test("the Ed25519 instruction equals the LiteSVM suites' one for the same seed", () => {
  const seed = Buffer.from(ed25519.seed, "hex");
  const message = Buffer.from(ed25519.message, "hex");
  const signature = prize.signMessage(seed, message);
  const publicKey = Keypair.fromSeed(seed).publicKey;
  const ix = prize.ed25519Instruction({ publicKey, signature, message });
  assert.equal(ix.programId.toBase58(), prize.ED25519_PROGRAM_ID.toBase58());
  assert.deepEqual(ix.keys, []);
  assert.equal(hex(ix.data), ed25519.data);
});

const builders = {
  initialize_config: prize.initializeConfig,
  set_allowed_mint: prize.setAllowedMint,
  freeze: prize.freeze,
  unfreeze: prize.unfreeze,
  propose_registrar: prize.proposeRegistrar,
  cancel_registrar: prize.cancelRegistrar,
  accept_registrar: prize.acceptRegistrar,
  propose_identity_authority: prize.proposeIdentityAuthority,
  cancel_identity_authority: prize.cancelIdentityAuthority,
  execute_identity_authority: prize.executeIdentityAuthority,
  propose_split_signer: prize.proposeSplitSigner,
  cancel_split_signer: prize.cancelSplitSigner,
  execute_split_signer: prize.executeSplitSigner,
  create_prize: prize.createPrize,
  deposit: prize.deposit,
  withdraw_unused: prize.withdrawUnused,
  claim_fees: prize.claimFees,
  open_staging: prize.openStaging,
  stage_entries: prize.stageEntries,
  close_staging: prize.closeStaging,
  propose_split: prize.proposeSplit,
  object_split: prize.objectSplit,
  void_split: prize.voidSplit,
  commit_split: prize.commitSplit,
  commit_split_award: prize.commitSplitAward,
  release_uncommitted_split: prize.releaseUncommittedSplit,
  commit_picks: prize.commitPicks,
  commit_pick_award: prize.commitPickAward,
  release_uncommitted_picks: prize.releaseUncommittedPicks,
  bind_wallet: prize.bindWallet,
  cancel_binding: prize.cancelBinding,
  void_binding: prize.voidBinding,
  pay: prize.pay,
  reclaim_award: prize.reclaimAward,
};

test("the committed IDL, the builders and the fixtures name the same instructions", () => {
  const names = idl.instructions.map((entry) => entry.name).sort();
  assert.equal(idl.address, prize.PROGRAM_ID.toBase58());
  assert.deepEqual(Object.keys(builders).sort(), names);
  assert.deepEqual(
    [...new Set(instructions.map((entry) => entry.instruction))].sort(),
    names,
  );
});

for (const fixture of instructions) {
  test(`${fixture.case}: accounts, flags and data equal the program's Anchor client`, () => {
    const ix = builders[fixture.instruction](fixture.inputs);
    assert.equal(ix.programId.toBase58(), prize.PROGRAM_ID.toBase58());
    assert.deepEqual(
      ix.keys.map((k) => ({
        pubkey: k.pubkey.toBase58(),
        signer: k.isSigner,
        writable: k.isWritable,
      })),
      fixture.accounts,
    );
    assert.equal(hex(ix.data), fixture.data);
    const declared = idl.instructions.find(
      (entry) => entry.name === fixture.instruction,
    );
    assert.equal(ix.keys.length, declared.accounts.length);
    assert.equal(
      hex(ix.data.subarray(0, 8)),
      hex(Buffer.from(declared.discriminator)),
    );
  });
}

test("numbers out of range are refused, not wrapped", () => {
  assert.throws(() => prize.u64(-1n), RangeError);
  assert.throws(() => prize.u64(1n << 64n), RangeError);
  assert.throws(() => prize.u32(2 ** 32), RangeError);
  assert.throws(() => prize.i64(1n << 63n), RangeError);
  assert.throws(() => prize.bytes32("ab"));
  assert.equal(prize.feeFor(101), 3n);
  assert.equal(prize.feeFor(1), 1n);
  assert.equal(prize.feeFor(1_000_000), 20_000n);
});

// spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it"
test("createPrize refuses a rule that is neither split nor sponsorPicks", () => {
  const base = {
    owner: Keypair.generate().publicKey,
    mint: Keypair.generate().publicKey,
    prizeId: "11".repeat(32),
    windowStart: 1_800_000_000,
    windowEnd: 1_800_086_400,
    payoutDeadline: 1_801_296_000,
    statedAmount: 100,
  };
  for (const rule of ["toString", "constructor", "__proto__", "hasOwnProperty"])
    assert.throws(() => prize.createPrize({ ...base, rule }), /rule is split or sponsorPicks/);
  assert.ok(prize.createPrize({ ...base, rule: "split" }));
  assert.ok(prize.createPrize({ ...base, rule: "sponsorPicks" }));
});
