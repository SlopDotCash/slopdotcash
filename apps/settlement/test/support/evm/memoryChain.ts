// spec/settlement/payoutHoldGate.md, "An approval already signed for a held account is withdrawn, and nobody else waits for it"
import type { Handler } from "@repo/platform/testing";
import { Response } from "miniflare";
import { privateKeyToAccount } from "viem/accounts";
import { encodeAbiParameters, keccak256, toHex } from "viem";
import { type Bytes32, type EvmAddress, type Hex, IMPLEMENTATION_SLOT, awardCall, bindingCall, escrowGetter, evmAddress, factoryGetter } from "../../../src/chain/evm/abi.ts";
import { vaultKey, vaultsCall } from "../../../src/chain/evm/factories.ts";
import { type SignedType2, readSignedType2 } from "../../../src/chain/evm/transactions.ts";

export interface MemoryAward {
  readonly actor: bigint;
  readonly gross: bigint;
  readonly fee: bigint;
  readonly sourceDigest: Bytes32;
}

export interface MemoryBinding {
  readonly actor: bigint;
  readonly destination: EvmAddress;
  readonly claimDigest: Bytes32;
}

interface Mined {
  readonly signed: SignedType2;
  readonly block: number;
}

const addressAt = (index: number) => evmAddress(`0x${index.toString(16).padStart(40, "0")}`) ?? ("0x" as EvmAddress);
const word = (value: string | bigint): Hex => (typeof value === "bigint" ? toHex(value, { size: 32 }) : `0x${value.slice(2).toLowerCase().padStart(64, "0")}`);
const quantity = (value: bigint | number) => `0x${value.toString(16)}`;

export const memoryPlaces = {
  vault: addressAt(0xa1),
  factory: addressAt(0xa2),
  vaultImplementation: addressAt(0xa3),
  factoryImplementation: addressAt(0xa4),
  owner: addressAt(0xb1),
  registrar: addressAt(0xb2),
  feeRecipient: addressAt(0xb3),
  upgrader: addressAt(0xb4),
  asset: addressAt(0xb5),
} as const;

export const memoryCode = { [memoryPlaces.vault]: "0x01", [memoryPlaces.factory]: "0x02", [memoryPlaces.vaultImplementation]: "0x03", [memoryPlaces.factoryImplementation]: "0x04" } as Readonly<Record<string, Hex>>;

export class MemoryChain {
  readonly chainId = 8453;
  readonly authority: EvmAddress;
  readonly sent: SignedType2[] = [];
  readonly awards = new Map<string, MemoryAward>();
  readonly bindings = new Map<bigint, MemoryBinding>();
  losesNewTransactions = false;
  baseFee = 1_000_000;
  finalHeight: number | undefined;
  private readonly reverted = new Set<string>();
  private readonly mempool = new Map<number, SignedType2>();
  private readonly mined = new Map<string, Mined>();
  private nonce = 0;
  private height = 100;
  private readonly answers: ReadonlyMap<string, Hex>;

  constructor(authorityKey: Hex, projectId: Bytes32) {
    this.authority = evmAddress(privateKeyToAccount(authorityKey).address) ?? ("0x" as EvmAddress);
    const p = memoryPlaces;
    const vault = Object.entries({ automaticPayoutVersion: word(1n), token: word(p.asset), owner: word(p.owner), feeRecipient: word(p.feeRecipient), factory: word(p.factory), bindingDelay: word(0n), purpose: word(0n), projectId, identityAuthority: word(this.authority) } as const)
      .map(([name, value]) => [`${p.vault}:${escrowGetter(name as Parameters<typeof escrowGetter>[0])}`, value] as const);
    const factory = Object.entries({ automaticPayoutVersion: word(1n), registrar: word(p.registrar), feeRecipient: word(p.feeRecipient), bindingDelay: word(0n), AUTHORITY_ROTATION_DELAY: word(0n), upgradeAuthority: word(p.upgrader) } as const)
      .map(([name, value]) => [`${p.factory}:${factoryGetter(name as Parameters<typeof factoryGetter>[0])}`, value] as const);
    const mapped = [`${p.factory}:${vaultsCall(vaultKey({ owner: p.owner, projectId, asset: p.asset, purpose: "OrdinaryPurpose" }))}`, word(p.vault)] as const;
    this.answers = new Map([...vault, ...factory, mapped]);
  }

  waiting(): ReadonlyArray<SignedType2> {
    return [...this.mempool.values()];
  }

  /** @throws {never} */
  revert(signed: SignedType2): void {
    this.mempool.set(signed.request.nonce, signed);
    this.reverted.add(signed.id);
  }

  /** @throws {never} */
  mine(): void {
    for (let next = this.mempool.get(this.nonce); next !== undefined; next = this.mempool.get(this.nonce)) {
      this.mempool.delete(this.nonce);
      this.nonce += 1;
      this.height += 1;
      this.mined.set(next.id, { signed: next, block: this.height });
      const bound = this.reverted.has(next.id) ? undefined : this.boundBy(next);
      if (bound !== undefined) this.bindings.set(bound.actor, bound);
    }
    this.height += 1;
  }

  readonly handler: Handler = async (request) => {
    const call = (await request.json()) as { readonly id: unknown; readonly method: string; readonly params: ReadonlyArray<unknown> };
    return Response.json({ jsonrpc: "2.0", id: call.id, ...this.answer(call.method, call.params) });
  };

  private boundBy(signed: SignedType2): MemoryBinding | undefined {
    if (signed.request.to !== memoryPlaces.vault) return undefined;
    const words = signed.request.data.slice(10);
    const at = (index: number) => `0x${words.slice(index * 64, index * 64 + 64)}` as Bytes32;
    const destination = evmAddress(`0x${at(1).slice(-40)}`);
    return destination === undefined ? undefined : { actor: BigInt(at(0)), destination, claimDigest: at(3) };
  }

  private blockHash(height: number): Hex {
    return keccak256(toHex(height, { size: 32 }));
  }

  private transaction(signed: SignedType2, block: number | undefined) {
    const { request, signature } = signed;
    return {
      hash: signed.id, from: signed.sender, to: request.to, nonce: quantity(request.nonce), input: request.data, value: quantity(request.value), gas: quantity(request.gas),
      maxFeePerGas: quantity(request.maxFeePerGas), maxPriorityFeePerGas: quantity(request.maxPriorityFeePerGas), accessList: [], type: "0x2",
      r: signature.r, s: signature.s, yParity: quantity(signature.yParity), v: quantity(signature.yParity),
      blockNumber: block === undefined ? null : quantity(block), blockHash: block === undefined ? null : this.blockHash(block), transactionIndex: block === undefined ? null : "0x0",
    };
  }

  private send(raw: Hex) {
    const signed = readSignedType2(raw);
    if (signed === undefined) return { error: { code: -32000, message: "not a type 2 transaction" } };
    this.sent.push(signed);
    const { nonce, maxFeePerGas, maxPriorityFeePerGas } = signed.request;
    if (nonce < this.nonce) return { error: { code: -32000, message: "nonce too low" } };
    const other = this.mempool.get(nonce);
    if (other !== undefined && other.id !== signed.id && (maxFeePerGas * 10n < other.request.maxFeePerGas * 11n || maxPriorityFeePerGas * 10n < other.request.maxPriorityFeePerGas * 11n)) return { error: { code: -32000, message: "replacement transaction underpriced" } };
    if (!this.losesNewTransactions) this.mempool.set(nonce, signed);
    return { result: signed.id };
  }

  private called(to: string, data: Hex) {
    const known = this.answers.get(`${to}:${data}`);
    if (known !== undefined) return { result: known };
    for (const [id, award] of this.awards) {
      if (data === awardCall(id as Bytes32)) return { result: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }, { type: "uint256" }, { type: "bool" }], [award.actor, award.gross, award.fee, award.sourceDigest, 1n, false]) };
    }
    const actor = data.startsWith(bindingCall(1n).slice(0, 10)) ? BigInt(`0x${data.slice(10)}`) : undefined;
    if (actor === undefined) return { error: { code: 3, message: `unexpected call ${to} ${data}` } };
    const bound = this.bindings.get(actor);
    return { result: encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "bytes32" }, { type: "uint256" }, { type: "bool" }], [bound?.destination ?? addressAt(0), bound === undefined ? 0n : 1n, bound?.claimDigest ?? word(0n), 1n, false]) };
  }

  private answer(method: string, params: ReadonlyArray<unknown>): { readonly result: unknown } | { readonly error: { readonly code: number; readonly message: string } } {
    const [first, second] = params;
    const text = typeof first === "string" ? first : "";
    if (method === "eth_chainId") return { result: quantity(this.chainId) };
    if (method === "eth_getBlockByNumber") {
      const height = text.startsWith("0x") ? Number(BigInt(text)) : text === "finalized" ? (this.finalHeight ?? this.height) : this.height;
      return { result: { number: quantity(height), hash: this.blockHash(height), parentHash: this.blockHash(height - 1), timestamp: quantity(Math.floor(Date.now() / 1000)), transactions: [...this.mined.values()].filter((entry) => entry.block === height).map((entry) => entry.signed.id), baseFeePerGas: quantity(this.baseFee) } };
    }
    if (method === "eth_getCode") return { result: memoryCode[text.toLowerCase()] ?? "0x" };
    if (method === "eth_getStorageAt") return { result: second !== IMPLEMENTATION_SLOT ? word(0n) : text.toLowerCase() === memoryPlaces.vault ? word(memoryPlaces.vaultImplementation) : word(memoryPlaces.factoryImplementation) };
    if (method === "eth_estimateGas") return { result: quantity(100_000) };
    if (method === "eth_getTransactionCount") {
      let next = this.nonce;
      if (second === "pending") while (this.mempool.has(next)) next += 1;
      return { result: quantity(next) };
    }
    if (method === "eth_sendRawTransaction") return this.send(text as Hex);
    if (method === "eth_getTransactionByHash") {
      const mined = this.mined.get(text.toLowerCase());
      const pending = this.waiting().find((signed) => signed.id === text.toLowerCase());
      return { result: mined !== undefined ? this.transaction(mined.signed, mined.block) : pending === undefined ? null : this.transaction(pending, undefined) };
    }
    if (method === "eth_getTransactionReceipt") {
      const mined = this.mined.get(text.toLowerCase());
      if (mined === undefined) return { result: null };
      const self = mined.signed.request.to === this.authority;
      return { result: { transactionHash: mined.signed.id, blockHash: this.blockHash(mined.block), blockNumber: quantity(mined.block), transactionIndex: "0x0", status: this.reverted.has(mined.signed.id) ? "0x0" : "0x1", from: mined.signed.sender, to: mined.signed.request.to, contractAddress: null, gasUsed: quantity(self ? 21_000 : 90_000), logs: [] } };
    }
    if (method === "eth_call" && typeof first === "object" && first !== null && "to" in first && "data" in first) return this.called(String(first.to).toLowerCase(), String(first.data).toLowerCase() as Hex);
    return { error: { code: -32601, message: `unexpected ${method}` } };
  }
}
