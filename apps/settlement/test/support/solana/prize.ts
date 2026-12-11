// spec/contracts/solanaPrize.md, "The program's upgrade authority writes the Config once, with four distinct keys, a non-zero network and a binding delay of at most 14 days"; spec/contracts/solanaPrize.md, "The registrar allows or disallows a mint for new prizes, and a mint it allows passes the token policy and has 6 decimals"; spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it"; spec/contracts/solanaPrize.md, "Anyone deposits the exact amount until the window ends, and a deposit gives no refund right"
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "@noble/hashes/sha2.js";
import { type Address, SYSTEM_PROGRAM, TOKEN_PROGRAM, addressOf, base58Encode, base64Decode, base64Encode } from "@repo/platform/chain/solana";
import { type Served, sbfBuild, serve, solanaValidator } from "@repo/platform/testing/chains";
import { repoRoot } from "@repo/platform/testing/paths";
import { Effect, Schedule, type Scope } from "effect";
import { Response, fetch } from "miniflare";
import type { Bytes32 } from "../../../src/chain/evm/abi.ts";
import { accountDiscriminator } from "../../../src/chain/solana/accounts.ts";
import { type I64, concat, i64le, u32le, utf8 } from "../../../src/chain/solana/bytes.ts";
import { type Built, INSTRUCTIONS_SYSVAR, anchorData, meta } from "../../../src/chain/solana/instructions.ts";
import { UPGRADEABLE_LOADER, keyBytes, programDataAddress, tokenAccountAddress } from "../../../src/chain/solana/pda.ts";
import { type PrizeAddresses, prizeAddresses } from "../../../src/chain/solana/prize/addresses.ts";
import { type PrizeEntry, bytes32Bytes, u32Bytes, u64Bytes } from "../../../src/chain/solana/prize/tree.ts";
import type { Instruction } from "../../../src/chain/solana/transactions.ts";
import { type Keypair, type ValidatorChain, classicMint, finalizedTime, keypair, programAccounts, submit, tokenAccount } from "./program.ts";

const contracts = join(repoRoot, "packages/contracts/solana");
const FIXTURE_LAMPORTS = 10_000_000;
const NETWORK = `0x${"5a".repeat(32)}` as Bytes32;
const BINDING_DELAY = 86_400n;
const PRELOAD_LAMPORTS = 100_000_000_000;

export type PrizeRuleName = "split" | "sponsorPicks";

export interface PrizeKeys {
  readonly payer: Keypair;
  readonly authority: Keypair;
  readonly registrar: Keypair;
  readonly identityAuthority: Keypair;
  readonly splitSigner: Keypair;
  readonly feeRecipient: Keypair;
  readonly sponsor: Keypair;
}

export interface PrizeChain extends ValidatorChain {
  readonly programId: Address;
  readonly addresses: PrizeAddresses;
  readonly config: { readonly address: Address; readonly network: Bytes32; readonly bindingDelay: bigint };
  readonly mint: Address;
  readonly sponsorTokens: Address;
  readonly keys: PrizeKeys;
}

const bool = (value: boolean) => Uint8Array.of(value ? 1 : 0);
const i64Bytes = (value: bigint) => i64le(value as I64);

function instruction(at: PrizeAddresses, name: string, accounts: Instruction["accounts"], ...args: ReadonlyArray<Uint8Array>): Instruction {
  return { program: at.program, accounts, data: anchorData(name, ...args) };
}

export function initializeConfig(at: PrizeAddresses, args: { readonly authority: Address; readonly registrar: Address; readonly identityAuthority: Address; readonly splitSigner: Address; readonly feeRecipient: Address; readonly network: Bytes32; readonly bindingDelay: bigint }): Instruction {
  return instruction(at, "initialize_config", [meta(args.authority, true, true), meta(at.config(), true), meta(at.program, false), meta(at.programData(), false), meta(SYSTEM_PROGRAM, false)],
    keyBytes(args.registrar), keyBytes(args.identityAuthority), keyBytes(args.splitSigner), keyBytes(args.feeRecipient), bytes32Bytes(args.network), i64Bytes(args.bindingDelay));
}

export function setAllowedMint(at: PrizeAddresses, args: { readonly registrar: Address; readonly payer: Address; readonly mint: Address; readonly allowed: boolean }): Instruction {
  return instruction(at, "set_allowed_mint", [meta(args.registrar, false, true), meta(args.payer, true, true), meta(at.config(), false), meta(args.mint, false), meta(at.allowedMint(args.mint), true), meta(SYSTEM_PROGRAM, false)], bool(args.allowed));
}

const registrarOnly = (at: PrizeAddresses, name: string, registrar: Address) => instruction(at, name, [meta(registrar, false, true), meta(at.config(), true)]);

export function proposeRotation(at: PrizeAddresses, args: { readonly registrar: Address; readonly role: "registrar" | "identity_authority" | "split_signer"; readonly next: Address }): Instruction {
  return instruction(at, `propose_${args.role}`, [meta(args.registrar, false, true), meta(at.config(), true)], keyBytes(args.next));
}

export function removeUpgradeAuthority(at: PrizeAddresses, args: { readonly authority: Address }): Instruction {
  return { program: UPGRADEABLE_LOADER, accounts: [meta(at.programData(), true), meta(args.authority, false, true)], data: u32Bytes(4) };
}

export function freeze(at: PrizeAddresses, args: { readonly registrar: Address }): Instruction {
  return registrarOnly(at, "freeze", args.registrar);
}

export function unfreeze(at: PrizeAddresses, args: { readonly registrar: Address }): Instruction {
  return registrarOnly(at, "unfreeze", args.registrar);
}

export function createPrize(at: PrizeAddresses, args: { readonly owner: Address; readonly mint: Address; readonly tokenProgram?: Address; readonly prizeId: Bytes32; readonly windowStart: bigint; readonly windowEnd: bigint; readonly payoutDeadline: bigint; readonly rule: PrizeRuleName; readonly statedAmount: bigint }): Instruction {
  const prize = at.prize(args.owner, args.prizeId);
  return instruction(at, "create_prize", [
    meta(args.owner, true, true),
    meta(at.config(), false),
    meta(at.allowedMint(args.mint), false),
    meta(args.mint, false),
    meta(prize, true),
    meta(at.vault(prize), true),
    meta(args.tokenProgram ?? TOKEN_PROGRAM, false),
    meta(SYSTEM_PROGRAM, false),
  ], bytes32Bytes(args.prizeId), i64Bytes(args.windowStart), i64Bytes(args.windowEnd), i64Bytes(args.payoutDeadline), Uint8Array.of(args.rule === "split" ? 0 : 1), u64Bytes(args.statedAmount));
}

export function deposit(at: PrizeAddresses, args: { readonly depositor: Address; readonly prize: Address; readonly mint: Address; readonly source: Address; readonly tokenProgram?: Address; readonly amount: bigint }): Instruction {
  return instruction(at, "deposit", [meta(args.depositor, false, true), meta(args.prize, true), meta(args.mint, false), meta(args.source, true), meta(at.vault(args.prize), true), meta(args.tokenProgram ?? TOKEN_PROGRAM, false)], u64Bytes(args.amount));
}

export function withdrawUnused(at: PrizeAddresses, args: { readonly owner: Address; readonly prize: Address; readonly mint: Address; readonly destination: Address; readonly tokenProgram?: Address; readonly gross: bigint; readonly split?: boolean }): Instruction {
  return instruction(at, "withdraw_unused", [
    meta(args.owner, false, true),
    meta(args.prize, true),
    meta(args.mint, false),
    meta(at.vault(args.prize), true),
    meta(args.destination, true),
    meta(args.tokenProgram ?? TOKEN_PROGRAM, false),
    meta(args.split === false ? at.program : at.split(args.prize), false),
  ], u64Bytes(args.gross));
}

export function objectSplit(at: PrizeAddresses, args: { readonly owner: Address; readonly prize: Address }): Instruction {
  return instruction(at, "object_split", [meta(args.owner, false, true), meta(args.prize, true), meta(at.split(args.prize), true)]);
}

export function voidSplit(at: PrizeAddresses, args: { readonly registrar: Address; readonly prize: Address }): Instruction {
  return instruction(at, "void_split", [meta(args.registrar, false, true), meta(at.config(), false), meta(at.split(args.prize), true)]);
}

export function commitPicks(at: PrizeAddresses, args: { readonly owner: Address; readonly prize: Address; readonly batch: number }): Instruction {
  return instruction(at, "commit_picks", [
    meta(args.owner, true, true),
    meta(at.config(), false),
    meta(args.prize, true),
    meta(at.staging(args.prize, args.owner), true),
    meta(at.batch(args.prize, args.batch), true),
    meta(INSTRUCTIONS_SYSVAR, false),
    meta(SYSTEM_PROGRAM, false),
  ], u32Bytes(args.batch));
}

export function cancelBinding(at: PrizeAddresses, args: { readonly owner: Address; readonly prize: Address; readonly actorId: bigint; readonly expectedVersion: bigint; readonly award?: Address }): Instruction {
  return instruction(at, "cancel_binding", [
    meta(args.owner, false, true),
    meta(at.config(), false),
    meta(args.prize, false),
    meta(at.binding(args.prize, args.actorId), true),
    meta(args.award ?? at.program, false),
  ], u64Bytes(args.actorId), u64Bytes(args.expectedVersion));
}

export function voidBinding(at: PrizeAddresses, args: { readonly registrar: Address; readonly prize: Address; readonly actorId: bigint }): Instruction {
  return instruction(at, "void_binding", [meta(args.registrar, false, true), meta(at.config(), false), meta(at.binding(args.prize, args.actorId), true)], u64Bytes(args.actorId));
}

export function reclaimAward(at: PrizeAddresses, args: { readonly owner: Address; readonly prize: Address; readonly sourceDigest: Bytes32 }): Instruction {
  return instruction(at, "reclaim_award", [meta(args.owner, false, true), meta(at.config(), false), meta(args.prize, true), meta(at.award(args.prize, args.sourceDigest), true)]);
}

/** @throws {never} */
export function word(text: string): Bytes32 {
  return `0x${text}` as Bytes32;
}

export function entryOf(raw: { readonly actorId: string; readonly gross: string; readonly sourceDigest: string }): PrizeEntry {
  return { actorId: BigInt(raw.actorId), gross: BigInt(raw.gross), sourceDigest: word(raw.sourceDigest) };
}

export function inputsOf(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inputsOf);
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([name, field]) => [name, inputsOf(field)]));
  if (typeof value === "string" && /^[0-9a-f]{64}$/u.test(value)) return word(value);
  if (typeof value === "string" && /^-?[0-9]+$/u.test(value)) return BigInt(value);
  return value;
}

export function unwrap(made: Built<Instruction> | Instruction): Instruction {
  if (!("kind" in made)) return made;
  if (made.kind === "refused") throw new Error(`The builder refused: ${made.issue}`);
  return made.value;
}

export function sortedEntries(entries: ReadonlyArray<PrizeEntry>): ReadonlyArray<PrizeEntry> {
  return [...entries].sort((left, right) => (left.sourceDigest < right.sourceDigest ? -1 : 1));
}

export interface PrizeFixtureInstruction {
  readonly case: string;
  readonly instruction: string;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly accounts: ReadonlyArray<{ readonly pubkey: string; readonly signer: boolean; readonly writable: boolean }>;
  readonly data: string;
}

export interface PrizeFixtures {
  readonly programId: Address;
  readonly idlAccounts: ReadonlyArray<{ readonly name: string; readonly discriminator: ReadonlyArray<number> }>;
  readonly trees: ReadonlyArray<{ readonly count: number; readonly entries: ReadonlyArray<{ readonly actorId: string; readonly gross: string; readonly sourceDigest: string }>; readonly leaves: ReadonlyArray<string>; readonly root: string; readonly proofs: ReadonlyArray<{ readonly index: number; readonly proof: ReadonlyArray<string> }> }>;
  readonly messages: ReadonlyArray<{ readonly kind: "split" | "picks"; readonly prize: string; readonly network: string; readonly root: string; readonly total: string; readonly count: number; readonly number: number; readonly message: string }>;
  readonly instructions: ReadonlyArray<PrizeFixtureInstruction>;
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(join(contracts, path), "utf8"));

export function prizeFixtures(): PrizeFixtures {
  const idl = readJson("idl/slop_prize.json") as { readonly address: Address; readonly accounts: PrizeFixtures["idlAccounts"] };
  return {
    programId: idl.address,
    idlAccounts: idl.accounts,
    trees: readJson("integration/fixtures/prize-tree.json") as PrizeFixtures["trees"],
    messages: (readJson("integration/fixtures/prize-messages.json") as { readonly messages: PrizeFixtures["messages"] }).messages,
    instructions: readJson("integration/fixtures/prize-instructions.json") as PrizeFixtures["instructions"],
  };
}

export interface PreloadedAccount {
  readonly address: Address;
  readonly owner: Address;
  readonly executable: boolean;
  readonly bytes: Uint8Array;
}

export interface PrizeChainOptions {
  readonly rehearsal?: boolean;
  readonly mint?: Address;
  readonly bindingDelay?: bigint;
  readonly preload?: (context: { readonly keys: Omit<PrizeKeys, "payer">; readonly mint: Address; readonly network: Bytes32; readonly bindingDelay: bigint; readonly code: Uint8Array }) => ReadonlyArray<PreloadedAccount>;
}

export function immutableProgramAccounts(program: Address, code: Uint8Array): ReadonlyArray<PreloadedAccount> {
  const data = programDataAddress(program);
  const header = new Uint8Array(45);
  header.set(u32le(3), 0);
  return [
    { address: program, owner: UPGRADEABLE_LOADER, executable: true, bytes: concat(u32le(2), keyBytes(data)) },
    { address: data, owner: UPGRADEABLE_LOADER, executable: false, bytes: concat(header, code) },
  ];
}

export function configBytes(fields: { readonly registrar: Address; readonly identityAuthority: Address; readonly splitSigner: Address; readonly feeRecipient: Address; readonly network: Bytes32; readonly bindingDelay: bigint }): Uint8Array {
  const data = new Uint8Array(298);
  data.set(concat(accountDiscriminator("Config"), keyBytes(fields.registrar), keyBytes(fields.identityAuthority), keyBytes(fields.splitSigner), keyBytes(fields.feeRecipient), bytes32Bytes(fields.network), i64Bytes(fields.bindingDelay)), 0);
  for (const pending of [177, 209, 241]) data.set(keyBytes(SYSTEM_PROGRAM), pending);
  return data;
}

export function prizeBytes(fields: { readonly owner: Address; readonly prizeId: Bytes32; readonly mint: Address }): Uint8Array {
  const data = new Uint8Array(256);
  data.set(concat(accountDiscriminator("Prize"), keyBytes(fields.owner), bytes32Bytes(fields.prizeId), keyBytes(fields.mint)), 0);
  return data;
}

async function started(options: PrizeChainOptions): Promise<PrizeChain & { close(): Promise<void> }> {
  const programId = prizeFixtures().programId;
  const bindingDelay = options.bindingDelay ?? BINDING_DELAY;
  const addresses = prizeAddresses(programId);
  const keys = { authority: keypair(), registrar: keypair(), identityAuthority: keypair(), splitSigner: keypair(), feeRecipient: keypair(), sponsor: keypair() };
  const testMint = addressOf(sha256(utf8("slop-test-prize-usdc-mint"))) as Address;
  const mint = options.mint ?? testMint;
  const sponsorTokens = tokenAccountAddress(keys.sponsor.address, mint, TOKEN_PROGRAM);
  const build = await sbfBuild(contracts, "programs/slop-prize/Cargo.toml", { features: options.rehearsal === true ? ["rehearsal"] : [] });
  const directory = await mkdtemp(join(tmpdir(), "slop-prize-accounts-"));
  const release = async () => {
    await build.close();
    await rm(directory, { recursive: true, force: true });
  };
  const validator = await (async () => {
    try {
      const code = new Uint8Array(await readFile(join(build.out, "slop_prize.so")));
      const accounts = [
        ...programAccounts(programId, keys.authority.address, code),
        { address: mint, owner: TOKEN_PROGRAM, executable: false, lamports: FIXTURE_LAMPORTS, bytes: classicMint(keys.sponsor.address) },
        { address: sponsorTokens, owner: TOKEN_PROGRAM, executable: false, lamports: FIXTURE_LAMPORTS, bytes: tokenAccount(mint, keys.sponsor.address, undefined) },
        ...(options.preload?.({ keys, mint, network: NETWORK, bindingDelay, code }) ?? []).map((account) => ({ ...account, lamports: PRELOAD_LAMPORTS })),
      ];
      const files = await Promise.all(accounts.map(async (account, at) => {
        const jsonPath = join(directory, `account-${at}.json`);
        await writeFile(jsonPath, JSON.stringify({
          pubkey: account.address,
          account: { lamports: account.lamports, data: [base64Encode(account.bytes), "base64"], owner: account.owner, executable: account.executable, rentEpoch: 0, space: account.bytes.length },
        }));
        return { address: account.address, jsonPath };
      }));
      return await solanaValidator({ accounts: files });
    } catch (error) {
      await release();
      throw error;
    }
  })();
  const close = async () => {
    try {
      await validator.close();
    } finally {
      await release();
    }
  };
  try {
    const payer = { address: validator.payer.address as Address, seed: validator.payer.secretKey.slice(0, 32) };
    for (const funded of [keys.authority, keys.identityAuthority, keys.sponsor]) await validator.airdrop(funded.address, 10_000_000_000n);
    const chain = { validator, programId, addresses, config: { address: addresses.config(), network: NETWORK, bindingDelay }, mint, sponsorTokens, keys: { ...keys, payer }, close };
    await submit(chain, keys.authority, [
      initializeConfig(addresses, { authority: keys.authority.address, registrar: keys.registrar.address, identityAuthority: keys.identityAuthority.address, splitSigner: keys.splitSigner.address, feeRecipient: keys.feeRecipient.address, network: NETWORK, bindingDelay }),
      setAllowedMint(addresses, { registrar: keys.registrar.address, payer: keys.authority.address, mint, allowed: true }),
    ], [keys.registrar]);
    return chain;
  } catch (error) {
    await close();
    throw error;
  }
}

export function prizeChain(options: PrizeChainOptions = {}): Effect.Effect<PrizeChain, never, Scope.Scope> {
  return Effect.acquireRelease(Effect.promise(() => started(options)), (chain) => Effect.promise(() => chain.close()));
}

export async function accountData(chain: ValidatorChain, address: Address): Promise<Uint8Array | undefined> {
  const answer = await chain.validator.rpc("getAccountInfo", [address, { encoding: "base64", commitment: "finalized" }]) as { readonly value: { readonly data: readonly [string, string] } | null };
  return answer.value === null ? undefined : base64Decode(answer.value.data[0]);
}

export function untilTime(chain: ValidatorChain, unix: bigint): Effect.Effect<void> {
  const reached = Effect.promise(() => finalizedTime(chain)).pipe(Effect.flatMap(({ time }) => (BigInt(time) >= unix ? Effect.void : Effect.fail(`The validator clock is before ${unix}`))));
  return reached.pipe(Effect.retry({ times: 600, schedule: Schedule.spaced("250 millis") }), Effect.orDie);
}

export interface ProxyControl {
  dropping: boolean;
}

export function preflightSkippingProxy(url: string, control: ProxyControl = { dropping: false }): Promise<Served> {
  return serve(async (request) => {
    const call = (await request.json()) as { readonly id?: unknown; readonly method?: string; readonly params?: ReadonlyArray<unknown> };
    const raw = call.method === "sendTransaction" && typeof call.params?.[0] === "string" ? base64Decode(call.params[0]) : undefined;
    if (control.dropping && raw !== undefined) return Response.json({ jsonrpc: "2.0", id: call.id, result: base58Encode(raw.subarray(1, 65)) });
    const forwarded = call.method === "sendTransaction" && call.params !== undefined ? { ...call, params: [call.params[0], { ...(call.params[1] as object), skipPreflight: true }] } : call;
    const answer = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(forwarded) });
    const text = await answer.text();
    if (!control.dropping || call.method !== "getLatestBlockhash") return new Response(text, { headers: { "content-type": "application/json" } });
    const reply = JSON.parse(text) as { readonly result: { readonly value: object } };
    return Response.json({ ...reply, result: { ...reply.result, value: { ...reply.result.value, lastValidBlockHeight: 0 } } });
  });
}
