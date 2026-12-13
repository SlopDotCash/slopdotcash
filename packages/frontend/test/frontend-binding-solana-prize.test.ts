// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"
import { REVIEWED_SOLANA_PRIZE_PROGRAMS, type ReviewedSolanaPrizeProgram } from "@repo/platform/chain/reviewed";
import { type Address, type Blockhash, base58Encode } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "@repo/settlement/chain/evm/abi";
import { type Digest, type I64, type U64, digest, i64, u64 } from "@repo/settlement/chain/solana/bytes";
import { bindWallet, bindingInstructions } from "@repo/settlement/chain/solana/instructions";
import { prizeAddresses } from "@repo/settlement/chain/solana/prize/addresses";
import { type PrizeBindingTerms, prizeBindWallet, prizeBindingInstructions } from "@repo/settlement/chain/solana/prize/instructions";
import { type Instruction, compileLegacy } from "@repo/settlement/chain/solana/transactions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type SolanaBindingContext, attesterKey, expectedSolanaMessage, preparedMessage } from "../src/wallets/core/bindingPlan.ts";
import { payloadLength, preparedBindingShape, preparedPrizeBindingShape, prizePayloadLength } from "../src/wallets/core/solanaWire.ts";

const bytesEqual = 'spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server\'s message before posting"';

const key = (fill: number) => base58Encode(new Uint8Array(32).fill(fill)) as Address;
const program = key(7);
const escrowProgram = key(8);
const sponsor = key(21);
const destination = key(31);
const blockhash = key(30) as unknown as Blockhash;
const prizeId = `0x${"5".repeat(64)}` as Bytes32;
const prize = prizeAddresses(program).prize(sponsor, prizeId);
const otherPrize = prizeAddresses(program).prize(sponsor, `0x${"6".repeat(64)}` as Bytes32);
const projectPda = key(40);
const domain = "9".repeat(64);
const claim = "c1".repeat(32);

const review: ReviewedSolanaPrizeProgram = {
  network: "solana-mainnet", sourceCommit: "0".repeat(40), programId: program, codeSha256: "0".repeat(64), registrar: key(41), identityAuthority: key(42),
  splitSigner: key(43), feeRecipient: key(44), networkDomain: domain, bindingDelaySeconds: 0n,
};
const reviewed = REVIEWED_SOLANA_PRIZE_PROGRAMS as ReviewedSolanaPrizeProgram[];

interface Signer { readonly address: Address; sign(message: Uint8Array): Promise<Uint8Array>; verify(key: Uint8Array, message: Uint8Array, signature: Uint8Array): Promise<boolean> }

async function signer(): Promise<Signer> {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {
    address: base58Encode(raw) as Address,
    sign: async (message) => new Uint8Array(await crypto.subtle.sign("Ed25519", pair.privateKey, Uint8Array.from(message))),
    verify: async (publicKey, message, signature) => crypto.subtle.verify("Ed25519", await crypto.subtle.importKey("raw", Uint8Array.from(publicKey), { name: "Ed25519" }, false, ["verify"]), Uint8Array.from(signature), Uint8Array.from(message)),
  };
}

let attester: Signer;

beforeAll(async () => {
  attester = await signer();
  reviewed.unshift(review);
});

afterAll(() => {
  reviewed.splice(reviewed.indexOf(review), 1);
});

const handed = (message: Uint8Array) => Uint8Array.from([2, ...new Array<number>(128).fill(0), ...message]);

function compiled(payer: Address, instructions: ReadonlyArray<Instruction>): Uint8Array {
  const made = compileLegacy({ payer, blockhash, instructions });
  if (made.kind !== "compiled") throw new Error("binding message refused");
  return made.bytes;
}

function prizeTerms(fields: Partial<PrizeBindingTerms> = {}): PrizeBindingTerms {
  return { identityAuthority: attester.address, destination, prize, actorId: 601n, expectedVersion: 3n, claimDigest: `0x${claim}` as Bytes32, expiresAt: 1_800_000_000n, ...fields };
}

function prizeMessage(fields: Partial<PrizeBindingTerms> = {}, payer: Address = attester.address): Uint8Array {
  const made = prizeBindingInstructions(prizeAddresses(program), prizeTerms(fields));
  if (made.kind !== "built") throw new Error("prize binding refused");
  return compiled(payer, made.value);
}

function escrowMessage(): Uint8Array {
  const built = bindWallet({
    program: escrowProgram, project: projectPda, payer: attester.address, identityAuthority: attester.address, destination,
    actor: u64(601n) as U64, network: digest(domain) as Digest, expectedVersion: u64(3n) as U64, claimDigest: digest(claim) as Digest, expiresAt: i64(1_800_000_000n) as I64,
  });
  if (built.kind !== "built") throw new Error("escrow binding refused");
  return compiled(attester.address, bindingInstructions(built.value));
}

const prizeContext = (fields: Partial<SolanaBindingContext> = {}): SolanaBindingContext => ({
  vault: prize, programId: program, projectPda: prize, networkDomain: domain, kind: "prize", githubUserId: "601", destination, claimDigest: claim, ...fields,
});
const escrowContext = (fields: Partial<SolanaBindingContext> = {}): SolanaBindingContext => ({
  vault: key(45), programId: escrowProgram, projectPda, networkDomain: domain, kind: "escrow", githubUserId: "601", destination, claimDigest: claim, ...fields,
});

async function accepted(prepared: Uint8Array, signature: Uint8Array, context: SolanaBindingContext) {
  const message = expectedSolanaMessage(prepared, context);
  return message !== undefined && Buffer.from(message).equals(Buffer.from(preparedMessage(prepared))) && await attester.verify(attesterKey(prepared), preparedMessage(prepared), signature);
}

function flipped(message: Uint8Array, at: number): Uint8Array {
  const copy = Uint8Array.from(message);
  copy[at] = (copy[at] ?? 0) ^ 1;
  return copy;
}

describe("A Solana prize binding is rebuilt from the deployment and compared byte for byte", () => {
  it(`the prize payload length is what prizeBindWallet builds, shorter than the escrow one (${bytesEqual})`, () => {
    const bind = prizeBindWallet(prizeAddresses(program), prizeTerms());
    if (bind.kind !== "built") throw new Error("prize binding refused");
    expect({ data: bind.value.data.length, prizePayloadLength, payloadLength }).toStrictEqual({ data: prizePayloadLength, prizePayloadLength: 64, payloadLength: 96 });
    const prepared = handed(prizeMessage());
    const count = prepared[132] ?? 0;
    const shortest = 165 + 32 * count + prizePayloadLength;
    expect([preparedPrizeBindingShape(prepared), preparedPrizeBindingShape(prepared.slice(0, shortest)), preparedPrizeBindingShape(prepared.slice(0, shortest - 1))]).toStrictEqual([true, true, false]);
    expect(preparedBindingShape(handed(escrowMessage()))).toBe(true);
  });

  it(`the prize binding's expected message equals the attester's prepared message, and the attester's signature verifies over it (${bytesEqual})`, async () => {
    const message = prizeMessage();
    const prepared = handed(message);
    expect(expectedSolanaMessage(prepared, prizeContext())).toStrictEqual(message);
    expect(await accepted(prepared, await attester.sign(message), prizeContext())).toBe(true);
  });

  it(`prize and escrow bindings do not cross (${bytesEqual})`, () => {
    const prizePrepared = handed(prizeMessage());
    const escrowPrepared = handed(escrowMessage());
    expect(expectedSolanaMessage(escrowPrepared, escrowContext())).toStrictEqual(escrowMessage());
    expect({
      prizeBytesEscrowContext: expectedSolanaMessage(prizePrepared, escrowContext()),
      prizeBytesEscrowContextNamingPrize: expectedSolanaMessage(prizePrepared, escrowContext({ programId: program, projectPda: prize })),
      escrowBytesPrizeContext: expectedSolanaMessage(escrowPrepared, prizeContext()),
      escrowBytesPrizeContextNamingEscrow: expectedSolanaMessage(escrowPrepared, prizeContext({ programId: escrowProgram, projectPda })),
      prizeBytesEscrowProgram: expectedSolanaMessage(prizePrepared, prizeContext({ programId: escrowProgram })),
      escrowBytesPrizeProgram: expectedSolanaMessage(escrowPrepared, escrowContext({ programId: program })),
    }).toStrictEqual({
      prizeBytesEscrowContext: undefined,
      prizeBytesEscrowContextNamingPrize: undefined,
      escrowBytesPrizeContext: undefined,
      escrowBytesPrizeContextNamingEscrow: undefined,
      prizeBytesEscrowProgram: undefined,
      escrowBytesPrizeProgram: undefined,
    });
  });

  it(`a prize binding whose destination, actor, prize, claim digest or program differs from the deployment's context is refused (${bytesEqual})`, () => {
    const prepared = handed(prizeMessage());
    expect({
      destination: expectedSolanaMessage(prepared, prizeContext({ destination: key(32) })),
      actor: expectedSolanaMessage(prepared, prizeContext({ githubUserId: "602" })),
      prize: expectedSolanaMessage(prepared, prizeContext({ projectPda: otherPrize })),
      claimDigest: expectedSolanaMessage(prepared, prizeContext({ claimDigest: "c2".repeat(32) })),
      program: expectedSolanaMessage(prepared, prizeContext({ programId: key(9) })),
      preparedForOtherDestination: expectedSolanaMessage(handed(prizeMessage({ destination: key(32) })), prizeContext()),
      preparedForOtherActor: expectedSolanaMessage(handed(prizeMessage({ actorId: 602n })), prizeContext()),
      preparedForOtherPrize: expectedSolanaMessage(handed(prizeMessage({ prize: otherPrize })), prizeContext()),
      preparedForOtherClaim: expectedSolanaMessage(handed(prizeMessage({ claimDigest: `0x${"c2".repeat(32)}` as Bytes32 })), prizeContext()),
    }).toStrictEqual({
      destination: undefined, actor: undefined, prize: undefined, claimDigest: undefined, program: undefined,
      preparedForOtherDestination: undefined, preparedForOtherActor: undefined, preparedForOtherPrize: undefined, preparedForOtherClaim: undefined,
    });
  });

  it(`a prize binding whose attester, expected version or expiry was changed after the attester signed is refused (${bytesEqual})`, async () => {
    const message = prizeMessage();
    const signature = await attester.sign(message);
    const payloadAt = message.length - prizePayloadLength;
    const otherAuthority = await signer();
    const other = prizeMessage({ identityAuthority: otherAuthority.address });
    expect({
      honest: await accepted(handed(message), signature, prizeContext()),
      version: await accepted(handed(flipped(message, payloadAt + 16)), signature, prizeContext()),
      expiry: await accepted(handed(flipped(message, payloadAt + 56)), signature, prizeContext()),
      attesterKey: await accepted(handed(flipped(message, 4)), signature, prizeContext()),
      identityAuthorityIsNotTheFeePayer: expectedSolanaMessage(handed(other), prizeContext()),
    }).toStrictEqual({ honest: true, version: false, expiry: false, attesterKey: false, identityAuthorityIsNotTheFeePayer: undefined });
  });

  it(`a prize binding whose payment row names another vault than the prize it rebuilds is refused (${bytesEqual})`, () => {
    const prepared = handed(prizeMessage());
    expect({
      rowNamesOtherVault: expectedSolanaMessage(prepared, prizeContext({ vault: otherPrize })),
      rowNamesThisPrize: expectedSolanaMessage(prepared, prizeContext({ vault: prize })),
    }).toStrictEqual({ rowNamesOtherVault: undefined, rowNamesThisPrize: prizeMessage() });
  });

  it(`a prize binding is refused while no Solana prize program is reviewed (${bytesEqual})`, () => {
    const prepared = handed(prizeMessage());
    reviewed.splice(reviewed.indexOf(review), 1);
    try {
      expect(expectedSolanaMessage(prepared, prizeContext())).toBeUndefined();
    } finally {
      reviewed.unshift(review);
    }
  });
});
