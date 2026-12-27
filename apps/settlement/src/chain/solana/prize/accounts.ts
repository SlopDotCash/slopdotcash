// spec/contracts/solanaPrize.md, "Every credited unit stays in exactly one bucket and the vault covers them all"; spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline"; spec/contracts/solanaPrize.md, "Anyone pays a committed award to the wallet of its actor's payable binding, at the version the caller names"
import { SYSTEM_PROGRAM, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "../../evm/abi.ts";
import { readI64, readU32, readU64, sameBytes } from "../bytes.ts";
import { accountDiscriminator } from "../accounts.ts";
import { bytes32Of } from "./tree.ts";

export type PrizeRule = "Split" | "SponsorPicks";

export interface PrizeConfig {
  readonly registrar: Address;
  readonly identityAuthority: Address;
  readonly splitSigner: Address;
  readonly feeRecipient: Address;
  readonly network: Bytes32;
  readonly bindingDelay: bigint;
  readonly frozen: boolean;
  readonly pendingRegistrar: Address;
  readonly pendingIdentityAuthority: Address;
  readonly pendingSplitSigner: Address;
  readonly registrarAt: bigint;
  readonly identityAuthorityAt: bigint;
  readonly splitSignerAt: bigint;
}

export interface PrizeAccount {
  readonly owner: Address;
  readonly prizeId: Bytes32;
  readonly mint: Address;
  readonly rule: PrizeRule;
  readonly windowStart: bigint;
  readonly windowEnd: bigint;
  readonly payoutDeadline: bigint;
  readonly statedAmount: bigint;
  readonly free: bigint;
  readonly reservedLists: bigint;
  readonly reservedPrincipal: bigint;
  readonly reservedFees: bigint;
  readonly accruedFees: bigint;
  readonly totalDeposited: bigint;
  readonly totalPaid: bigint;
  readonly totalPayoutFees: bigint;
  readonly totalWithdrawn: bigint;
  readonly totalWithdrawalFees: bigint;
  readonly picksBatches: number;
  readonly lastPickSource: Bytes32;
  readonly objectionUsed: boolean;
}

export interface StagingAccount {
  readonly prize: Address;
  readonly stager: Address;
  readonly count: number;
  readonly total: bigint;
  readonly firstSource: Bytes32;
  readonly lastSource: Bytes32;
  readonly frontier: ReadonlyArray<Bytes32>;
}

export interface SplitAccount {
  readonly prize: Address;
  readonly root: Bytes32;
  readonly total: bigint;
  readonly count: number;
  readonly round: number;
  readonly proposedAt: bigint;
  readonly committedAt: bigint;
  readonly awarded: bigint;
  readonly objected: boolean;
  readonly voided: boolean;
  readonly committed: boolean;
  readonly released: boolean;
}

export interface PicksBatchAccount {
  readonly prize: Address;
  readonly batch: number;
  readonly root: Bytes32;
  readonly total: bigint;
  readonly count: number;
  readonly committedAt: bigint;
  readonly awarded: bigint;
  readonly released: boolean;
}

export interface AwardAccount {
  readonly prize: Address;
  readonly sourceDigest: Bytes32;
  readonly actorId: bigint;
  readonly gross: bigint;
  readonly fee: bigint;
  readonly committedAt: bigint;
  readonly paid: boolean;
  readonly reclaimed: boolean;
}

export interface BindingSlot {
  readonly destination: Address;
  readonly version: bigint;
  readonly claimDigest: Bytes32;
  readonly activatesAt: bigint;
  readonly cancelled: boolean;
}

export interface BindingAccount {
  readonly prize: Address;
  readonly actorId: bigint;
  readonly latest: BindingSlot;
  readonly prior: BindingSlot;
  readonly paidVersion: bigint;
  readonly cancelCount: number;
}

const FRONTIER_LEVELS = 9;

class Malformed extends Error {}

class Reader {
  private at = 8;
  constructor(private readonly data: Uint8Array) {}
  private take(length: number): number {
    const at = this.at;
    this.at += length;
    return at;
  }
  key(): Address {
    const at = this.take(32);
    return addressOf(this.data.slice(at, at + 32)) as Address;
  }
  hash(): Bytes32 {
    const at = this.take(32);
    return bytes32Of(this.data.slice(at, at + 32));
  }
  u64(): bigint {
    return readU64(this.data, this.take(8));
  }
  i64(): bigint {
    return readI64(this.data, this.take(8));
  }
  u32(): number {
    return readU32(this.data, this.take(4));
  }
  u8(): number {
    return this.data[this.take(1)];
  }
  flag(): boolean {
    const value = this.u8();
    if (value > 1) throw new Malformed();
    return value === 1;
  }
  slot(): BindingSlot {
    return { destination: this.key(), version: this.u64(), claimDigest: this.hash(), activatesAt: this.i64(), cancelled: this.flag() };
  }
}

function decoded<A>(data: Uint8Array, name: string, size: number, read: (reader: Reader) => A): A | undefined {
  if (data.length !== size || !sameBytes(data.subarray(0, 8), accountDiscriminator(name))) return undefined;
  try {
    return read(new Reader(data));
  } catch (error) {
    if (error instanceof Malformed) return undefined;
    throw error;
  }
}

/** @throws {never} */
export function decodeConfig(data: Uint8Array): PrizeConfig | undefined {
  return decoded(data, "Config", 298, (r) => {
    const registrar = r.key();
    const identityAuthority = r.key();
    const splitSigner = r.key();
    const feeRecipient = r.key();
    const network = r.hash();
    const bindingDelay = r.i64();
    const frozen = r.flag();
    const pendingRegistrar = r.key();
    const pendingIdentityAuthority = r.key();
    const pendingSplitSigner = r.key();
    const registrarAt = r.i64();
    const identityAuthorityAt = r.i64();
    const splitSignerAt = r.i64();
    // spec/contracts/solanaPrize.md alwaysRotationNoticed: a pending rotation carries a positive effective time
    if (
      (pendingRegistrar !== SYSTEM_PROGRAM && registrarAt <= 0n) ||
      (pendingIdentityAuthority !== SYSTEM_PROGRAM && identityAuthorityAt <= 0n) ||
      (pendingSplitSigner !== SYSTEM_PROGRAM && splitSignerAt <= 0n)
    )
      throw new Malformed();
    return {
      registrar,
      identityAuthority,
      splitSigner,
      feeRecipient,
      network,
      bindingDelay,
      frozen,
      pendingRegistrar,
      pendingIdentityAuthority,
      pendingSplitSigner,
      registrarAt,
      identityAuthorityAt,
      splitSignerAt,
    };
  });
}

function rule(r: Reader): PrizeRule {
  const value = r.u8();
  if (value > 1) throw new Malformed();
  return value === 0 ? "Split" : "SponsorPicks";
}

/** @throws {never} */
export function decodePrize(data: Uint8Array): PrizeAccount | undefined {
  return decoded(data, "Prize", 256, (r) => ({
    owner: r.key(),
    prizeId: r.hash(),
    mint: r.key(),
    rule: rule(r),
    windowStart: r.i64(),
    windowEnd: r.i64(),
    payoutDeadline: r.i64(),
    statedAmount: r.u64(),
    free: r.u64(),
    reservedLists: r.u64(),
    reservedPrincipal: r.u64(),
    reservedFees: r.u64(),
    accruedFees: r.u64(),
    totalDeposited: r.u64(),
    totalPaid: r.u64(),
    totalPayoutFees: r.u64(),
    totalWithdrawn: r.u64(),
    totalWithdrawalFees: r.u64(),
    picksBatches: r.u32(),
    lastPickSource: r.hash(),
    objectionUsed: r.flag(),
  }));
}

/** @throws {never} */
export function decodeStaging(data: Uint8Array): StagingAccount | undefined {
  return decoded(data, "Staging", 437, (r) => ({
    prize: r.key(),
    stager: r.key(),
    count: r.u32(),
    total: r.u64(),
    firstSource: r.hash(),
    lastSource: r.hash(),
    frontier: Array.from({ length: FRONTIER_LEVELS }, () => r.hash()),
  }));
}

/** @throws {never} */
export function decodeSplit(data: Uint8Array): SplitAccount | undefined {
  return decoded(data, "Split", 117, (r) => ({
    prize: r.key(),
    root: r.hash(),
    total: r.u64(),
    count: r.u32(),
    round: r.u32(),
    proposedAt: r.i64(),
    committedAt: r.i64(),
    awarded: r.u64(),
    objected: r.flag(),
    voided: r.flag(),
    committed: r.flag(),
    released: r.flag(),
  }));
}

/** @throws {never} */
export function decodePicksBatch(data: Uint8Array): PicksBatchAccount | undefined {
  return decoded(data, "PicksBatch", 106, (r) => ({
    prize: r.key(),
    batch: r.u32(),
    root: r.hash(),
    total: r.u64(),
    count: r.u32(),
    committedAt: r.i64(),
    awarded: r.u64(),
    released: r.flag(),
  }));
}

/** @throws {never} */
export function decodeAward(data: Uint8Array): AwardAccount | undefined {
  return decoded(data, "Award", 107, (r) => ({
    prize: r.key(),
    sourceDigest: r.hash(),
    actorId: r.u64(),
    gross: r.u64(),
    fee: r.u64(),
    committedAt: r.i64(),
    paid: r.flag(),
    reclaimed: r.flag(),
  }));
}

/** @throws {never} */
export function decodeBinding(data: Uint8Array): BindingAccount | undefined {
  return decoded(data, "Binding", 220, (r) => ({
    prize: r.key(),
    actorId: r.u64(),
    latest: r.slot(),
    prior: r.slot(),
    paidVersion: r.u64(),
    cancelCount: r.u8(),
  }));
}

/** @throws {never} */
export function payableBinding(binding: BindingAccount, now: bigint): { readonly destination: Address; readonly version: bigint } | undefined {
  const slot = now < binding.latest.activatesAt ? binding.prior : binding.latest;
  return slot.version !== 0n && !slot.cancelled ? { destination: slot.destination, version: slot.version } : undefined;
}
