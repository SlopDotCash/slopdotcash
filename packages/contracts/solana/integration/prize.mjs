/** The slop-prize program from JavaScript: its addresses, award tree, attestation messages
 * and one instruction builder per instruction. Pure: nothing here opens a connection or reads a
 * file, so off-chain services and the validator suite share it. Account order, signer and
 * writable flags, and data bytes are checked against the program's own Anchor client by
 * integration/prize-bytes.unit.mjs.
 */
import { createHash, createPrivateKey, sign } from "node:crypto";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  PublicKey,
  SystemProgram,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  TransactionInstruction,
} from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey(
  "Cvp9JyLxb6SS4CNiMn389QxAJnGo9a2GB2oo5z5cwTej",
);
export const ED25519_PROGRAM_ID = new PublicKey(
  "Ed25519SigVerify111111111111111111111111111",
);
export const BPF_UPGRADEABLE_LOADER = new PublicKey(
  "BPFLoaderUpgradeab1e11111111111111111111111",
);
export const SPLIT_PREFIX = Buffer.from("slop-prize-split-v1");
export const PICKS_PREFIX = Buffer.from("slop-prize-picks-v1");
/** Levels of a staging account's frontier. */
export const LEVELS = 9;

const sha256 = (...parts) => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest();
};

const key = (value) =>
  value instanceof PublicKey ? value : new PublicKey(value);

/** 32 bytes from a Buffer, a Uint8Array, an array of numbers or a 64-digit hex string. */
export function bytes32(value) {
  const bytes =
    typeof value === "string"
      ? /^[0-9a-f]{64}$/iu.test(value)
        ? Buffer.from(value, "hex")
        : null
      : Array.isArray(value) &&
          !value.every(
            (byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255,
          )
        ? null
        : Buffer.from(value);
  if (!bytes || bytes.length !== 32)
    throw new Error("Expected 32 bytes or 64 hex digits");
  return bytes;
}

function unsigned(value, bits) {
  const number = BigInt(value);
  if (number < 0n || number >= 1n << BigInt(bits))
    throw new RangeError(`Value out of range for u${bits}`);
  return number;
}

export const u32 = (value) => {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(Number(unsigned(value, 32)));
  return out;
};
export const u64 = (value) => {
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(unsigned(value, 64));
  return out;
};
export const i64 = (value) => {
  const out = Buffer.alloc(8);
  out.writeBigInt64LE(BigInt(value));
  return out;
};
const bool = (value) => Buffer.from([value ? 1 : 0]);

const pda = (...seeds) =>
  PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];

/** Every program-derived address of the program. */
export const addresses = {
  config: () => pda(Buffer.from("config")),
  allowedMint: (mint) => pda(Buffer.from("mint"), key(mint).toBuffer()),
  prize: (owner, prizeId) =>
    pda(Buffer.from("prize"), key(owner).toBuffer(), bytes32(prizeId)),
  vault: (prize) => pda(Buffer.from("vault"), key(prize).toBuffer()),
  staging: (prize, stager) =>
    pda(Buffer.from("staging"), key(prize).toBuffer(), key(stager).toBuffer()),
  split: (prize) => pda(Buffer.from("split"), key(prize).toBuffer()),
  batch: (prize, batch) =>
    pda(Buffer.from("batch"), key(prize).toBuffer(), u32(batch)),
  award: (prize, sourceDigest) =>
    pda(Buffer.from("award"), key(prize).toBuffer(), bytes32(sourceDigest)),
  binding: (prize, actorId) =>
    pda(Buffer.from("binding"), key(prize).toBuffer(), u64(actorId)),
  programData: () =>
    PublicKey.findProgramAddressSync(
      [PROGRAM_ID.toBuffer()],
      BPF_UPGRADEABLE_LOADER,
    )[0],
};

/** The Borsh bytes of one award entry: actor id u64, gross u64, source digest. */
export const entryBytes = (entry) =>
  Buffer.concat([
    u64(entry.actorId),
    u64(entry.gross),
    bytes32(entry.sourceDigest),
  ]);

/** The leaf hash of one entry: `sha256(0x00, actor_id LE, gross LE, source_digest)`. */
export const leaf = (entry) => sha256(Buffer.from([0]), entryBytes(entry));

/** The hash of two child nodes: `sha256(0x01, left, right)`. */
export const node = (left, right) =>
  sha256(Buffer.from([1]), bytes32(left), bytes32(right));

/** The award tree of `entries` built level by level (an odd last node moves up unchanged):
 * its leaves, its root and, for every entry, the proof the program's award instructions take,
 * from the bottom level up. */
export function treeOf(entries) {
  if (entries.length === 0) throw new Error("An award tree needs an entry");
  const leaves = entries.map(leaf);
  const proofs = entries.map(() => []);
  const positions = entries.map((_, index) => index);
  let level = leaves;
  while (level.length > 1) {
    for (let index = 0; index < positions.length; index++) {
      const position = positions[index];
      const sibling =
        position % 2 === 1
          ? position - 1
          : position + 1 < level.length
            ? position + 1
            : null;
      if (sibling !== null) proofs[index].push(level[sibling]);
      positions[index] = Math.floor(position / 2);
    }
    const up = [];
    for (let index = 0; index < level.length; index += 2)
      up.push(
        index + 1 < level.length
          ? node(level[index], level[index + 1])
          : level[index],
      );
    level = up;
  }
  return { leaves, root: level[0], proofs };
}

/** The root a staging account's frontier holds for its first `count` entries, as the program
 * computes it; null for an empty list. */
export function stagedRoot(frontier, count) {
  let acc = null;
  for (let level = 0; level < LEVELS; level++)
    if ((count >> level) & 1)
      acc = acc === null ? bytes32(frontier[level]) : node(frontier[level], acc);
  return acc;
}

function attestation(prefix, { prize, network, root, total, count }, number) {
  return Buffer.concat([
    prefix,
    PROGRAM_ID.toBuffer(),
    key(prize).toBuffer(),
    bytes32(network),
    bytes32(root),
    u64(total),
    u32(count),
    u32(number),
  ]);
}

/** The 163-byte message the split signer signs to attest split round `round`. */
export const splitMessage = (fields) =>
  attestation(SPLIT_PREFIX, fields, fields.round);

/** The 163-byte message the split signer signs to attest picks batch `batch`. */
export const picksMessage = (fields) =>
  attestation(PICKS_PREFIX, fields, fields.batch);

const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

/** An Ed25519 signature over `message` by the key whose 32-byte secret seed is `seed`. */
export function signMessage(seed, message) {
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519, bytes32(seed)]),
    format: "der",
    type: "pkcs8",
  });
  return sign(null, Buffer.from(message), privateKey);
}

/** The Ed25519 program instruction checking one signature by `publicKey` over `message`, with
 * every offset inside this instruction's own data (public key at 16, signature at 48, message
 * at 112), as the program's attested instructions require just before them. */
export function ed25519Instruction({ publicKey, signature, message }) {
  const signatureBytes = Buffer.from(signature);
  if (signatureBytes.length !== 64)
    throw new Error("An Ed25519 signature is 64 bytes");
  const text = Buffer.from(message);
  const header = Buffer.alloc(16);
  header[0] = 1;
  for (const [at, value] of [
    [2, 48],
    [4, 0xffff],
    [6, 16],
    [8, 0xffff],
    [10, 112],
    [12, text.length],
    [14, 0xffff],
  ])
    header.writeUInt16LE(value, at);
  return new TransactionInstruction({
    programId: ED25519_PROGRAM_ID,
    keys: [],
    data: Buffer.concat([
      header,
      key(publicKey).toBuffer(),
      signatureBytes,
      text,
    ]),
  });
}

const discriminator = (name) => sha256(`global:${name}`).subarray(0, 8);
const meta = (pubkey, isSigner, isWritable) => ({
  pubkey: key(pubkey),
  isSigner,
  isWritable,
});
const signer = (pubkey) => meta(pubkey, true, false);
const signerMut = (pubkey) => meta(pubkey, true, true);
const readonly = (pubkey) => meta(pubkey, false, false);
const writable = (pubkey) => meta(pubkey, false, true);
const absent = () => readonly(PROGRAM_ID);
const system = () => readonly(SystemProgram.programId);
const config = () => readonly(addresses.config());

function instruction(name, keys, ...args) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys,
    data: Buffer.concat([discriminator(name), ...args]),
  });
}

const vec = (items, encode) =>
  Buffer.concat([u32(items.length), ...items.map(encode)]);
const RULES = { split: 0, sponsorPicks: 1 };

export const initializeConfig = ({
  authority,
  registrar,
  identityAuthority,
  splitSigner,
  feeRecipient,
  network,
  bindingDelay,
}) =>
  instruction(
    "initialize_config",
    [
      signerMut(authority),
      writable(addresses.config()),
      readonly(PROGRAM_ID),
      readonly(addresses.programData()),
      system(),
    ],
    key(registrar).toBuffer(),
    key(identityAuthority).toBuffer(),
    key(splitSigner).toBuffer(),
    key(feeRecipient).toBuffer(),
    bytes32(network),
    i64(bindingDelay),
  );

export const setAllowedMint = ({ registrar, payer, mint, allowed }) =>
  instruction(
    "set_allowed_mint",
    [
      signer(registrar),
      signerMut(payer),
      config(),
      readonly(mint),
      writable(addresses.allowedMint(mint)),
      system(),
    ],
    bool(allowed),
  );

const registrarOnly = (name, registrar, ...args) =>
  instruction(
    name,
    [signer(registrar), writable(addresses.config())],
    ...args,
  );

export const freeze = ({ registrar }) => registrarOnly("freeze", registrar);
export const unfreeze = ({ registrar }) => registrarOnly("unfreeze", registrar);
export const proposeRegistrar = ({ registrar, next }) =>
  registrarOnly("propose_registrar", registrar, key(next).toBuffer());
export const cancelRegistrar = ({ registrar }) =>
  registrarOnly("cancel_registrar", registrar);
export const acceptRegistrar = ({ next }) =>
  instruction("accept_registrar", [
    signer(next),
    writable(addresses.config()),
  ]);
export const proposeIdentityAuthority = ({ registrar, next }) =>
  registrarOnly("propose_identity_authority", registrar, key(next).toBuffer());
export const cancelIdentityAuthority = ({ registrar }) =>
  registrarOnly("cancel_identity_authority", registrar);
export const executeIdentityAuthority = () =>
  instruction("execute_identity_authority", [writable(addresses.config())]);
export const proposeSplitSigner = ({ registrar, next }) =>
  registrarOnly("propose_split_signer", registrar, key(next).toBuffer());
export const cancelSplitSigner = ({ registrar }) =>
  registrarOnly("cancel_split_signer", registrar);
export const executeSplitSigner = () =>
  instruction("execute_split_signer", [writable(addresses.config())]);

export function createPrize({
  owner,
  mint,
  tokenProgram = TOKEN_PROGRAM_ID,
  prizeId,
  windowStart,
  windowEnd,
  payoutDeadline,
  rule,
  statedAmount,
}) {
  if (!(rule in RULES)) throw new Error("rule is split or sponsorPicks");
  const prize = addresses.prize(owner, prizeId);
  return instruction(
    "create_prize",
    [
      signerMut(owner),
      config(),
      readonly(addresses.allowedMint(mint)),
      readonly(mint),
      writable(prize),
      writable(addresses.vault(prize)),
      readonly(tokenProgram),
      system(),
    ],
    bytes32(prizeId),
    i64(windowStart),
    i64(windowEnd),
    i64(payoutDeadline),
    Buffer.from([RULES[rule]]),
    u64(statedAmount),
  );
}

export const deposit = ({
  depositor,
  prize,
  mint,
  source,
  tokenProgram = TOKEN_PROGRAM_ID,
  amount,
}) =>
  instruction(
    "deposit",
    [
      signer(depositor),
      writable(prize),
      readonly(mint),
      writable(source),
      writable(addresses.vault(prize)),
      readonly(tokenProgram),
    ],
    u64(amount),
  );

/** `split` true passes the prize's Split account (needed once a split is committed); false
 * passes none. */
export const withdrawUnused = ({
  owner,
  prize,
  mint,
  destination,
  tokenProgram = TOKEN_PROGRAM_ID,
  gross,
  split = true,
}) =>
  instruction(
    "withdraw_unused",
    [
      signer(owner),
      writable(prize),
      readonly(mint),
      writable(addresses.vault(prize)),
      writable(destination),
      readonly(tokenProgram),
      split ? readonly(addresses.split(prize)) : absent(),
    ],
    u64(gross),
  );

export const claimFees = ({
  prize,
  mint,
  feeAccount,
  tokenProgram = TOKEN_PROGRAM_ID,
}) =>
  instruction("claim_fees", [
    config(),
    writable(prize),
    readonly(mint),
    writable(addresses.vault(prize)),
    writable(feeAccount),
    readonly(tokenProgram),
  ]);

export const openStaging = ({ stager, prize }) =>
  instruction("open_staging", [
    signerMut(stager),
    readonly(prize),
    writable(addresses.staging(prize, stager)),
    system(),
  ]);

export const stageEntries = ({ stager, prize, entries }) =>
  instruction(
    "stage_entries",
    [signer(stager), writable(addresses.staging(prize, stager))],
    vec(entries, entryBytes),
  );

export const closeStaging = ({ stager, prize }) =>
  instruction("close_staging", [
    signerMut(stager),
    writable(addresses.staging(prize, stager)),
  ]);

/** Must directly follow the split signer's `ed25519Instruction` over `splitMessage`. */
export const proposeSplit = ({ proposer, prize }) =>
  instruction("propose_split", [
    signerMut(proposer),
    config(),
    readonly(prize),
    writable(addresses.staging(prize, proposer)),
    writable(addresses.split(prize)),
    readonly(SYSVAR_INSTRUCTIONS_PUBKEY),
    system(),
  ]);

export const objectSplit = ({ owner, prize }) =>
  instruction("object_split", [
    signer(owner),
    writable(prize),
    writable(addresses.split(prize)),
  ]);

export const voidSplit = ({ registrar, prize }) =>
  instruction("void_split", [
    signer(registrar),
    config(),
    writable(addresses.split(prize)),
  ]);

export const commitSplit = ({ prize }) =>
  instruction("commit_split", [
    config(),
    writable(prize),
    writable(addresses.split(prize)),
  ]);

export const commitSplitAward = ({ payer, prize, entry, index, proof }) =>
  instruction(
    "commit_split_award",
    [
      signerMut(payer),
      config(),
      writable(prize),
      writable(addresses.split(prize)),
      writable(addresses.award(prize, entry.sourceDigest)),
      system(),
    ],
    entryBytes(entry),
    u32(index),
    vec(proof, bytes32),
  );

export const releaseUncommittedSplit = ({ owner, prize }) =>
  instruction("release_uncommitted_split", [
    signer(owner),
    config(),
    writable(prize),
    writable(addresses.split(prize)),
  ]);

/** Must directly follow the split signer's `ed25519Instruction` over `picksMessage`. */
export const commitPicks = ({ owner, prize, batch }) =>
  instruction(
    "commit_picks",
    [
      signerMut(owner),
      config(),
      writable(prize),
      writable(addresses.staging(prize, owner)),
      writable(addresses.batch(prize, batch)),
      readonly(SYSVAR_INSTRUCTIONS_PUBKEY),
      system(),
    ],
    u32(batch),
  );

export const commitPickAward = ({ payer, prize, batch, entry, index, proof }) =>
  instruction(
    "commit_pick_award",
    [
      signerMut(payer),
      config(),
      writable(prize),
      writable(addresses.batch(prize, batch)),
      writable(addresses.award(prize, entry.sourceDigest)),
      system(),
    ],
    u32(batch),
    entryBytes(entry),
    u32(index),
    vec(proof, bytes32),
  );

export const releaseUncommittedPicks = ({ owner, prize, batch }) =>
  instruction(
    "release_uncommitted_picks",
    [
      signer(owner),
      config(),
      writable(prize),
      writable(addresses.batch(prize, batch)),
    ],
    u32(batch),
  );

export const bindWallet = ({
  identityAuthority,
  destination,
  prize,
  actorId,
  expectedVersion,
  claimDigest,
  expiresAt,
}) =>
  instruction(
    "bind_wallet",
    [
      signerMut(identityAuthority),
      signer(destination),
      config(),
      readonly(prize),
      writable(addresses.binding(prize, actorId)),
      system(),
    ],
    u64(actorId),
    u64(expectedVersion),
    bytes32(claimDigest),
    i64(expiresAt),
  );

/** `award`, when given, is an award of this prize to this actor whose commit window may allow
 * the cancel. */
export const cancelBinding = ({
  owner,
  prize,
  actorId,
  expectedVersion,
  award,
}) =>
  instruction(
    "cancel_binding",
    [
      signer(owner),
      config(),
      readonly(prize),
      writable(addresses.binding(prize, actorId)),
      award ? readonly(award) : absent(),
    ],
    u64(actorId),
    u64(expectedVersion),
  );

export const voidBinding = ({ registrar, prize, actorId }) =>
  instruction(
    "void_binding",
    [signer(registrar), config(), writable(addresses.binding(prize, actorId))],
    u64(actorId),
  );

/** Pays the award at `sourceDigest` to `destination`'s associated token account for the
 * prize's mint, which `payer` creates when missing. `actorId` is the award's actor. */
export const pay = ({
  payer,
  prize,
  sourceDigest,
  actorId,
  mint,
  destination,
  tokenProgram = TOKEN_PROGRAM_ID,
  expectedVersion,
}) =>
  instruction(
    "pay",
    [
      signerMut(payer),
      config(),
      writable(prize),
      writable(addresses.award(prize, sourceDigest)),
      writable(addresses.binding(prize, actorId)),
      readonly(mint),
      writable(addresses.vault(prize)),
      readonly(destination),
      writable(
        getAssociatedTokenAddressSync(
          key(mint),
          key(destination),
          true,
          key(tokenProgram),
        ),
      ),
      readonly(tokenProgram),
      readonly(ASSOCIATED_TOKEN_PROGRAM_ID),
      system(),
    ],
    u64(expectedVersion),
  );

export const reclaimAward = ({ owner, prize, sourceDigest }) =>
  instruction("reclaim_award", [
    signer(owner),
    config(),
    writable(prize),
    writable(addresses.award(prize, sourceDigest)),
  ]);

/** The 2% fee of an award or a withdrawal, rounded up. */
export const feeFor = (gross) => (BigInt(gross) + 49n) / 50n;
