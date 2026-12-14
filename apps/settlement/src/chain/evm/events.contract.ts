// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { Arbitrary, Schema } from "effect";
import { encodeAbiParameters, encodeEventTopics, parseAbi } from "viem";
import { contract } from "vibestack/testing";
import { type Bytes32, type EvmAddress, type Hex, U64_MAX, U128_MAX, U256_MAX } from "./abi.ts";
import { adapterVectors } from "./adapterVectors.ts";
import { type DecodedLog, EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "./events.ts";

export const eventTopicsMatchTheDeployedAdapter = contract({
  input: Arbitrary.Constant(adapterVectors.topics),
  run: (recorded) => Object.entries(recorded).map(([name, topic]) => [topic, EVENT_TOPICS[name as keyof typeof EVENT_TOPICS]] as const),
  invariant: (_recorded, pairs) => pairs.length === 12 && pairs.every(([recorded, computed]) => recorded === computed),
});

const independent = parseAbi([
  "event AwardCommitted(bytes32 indexed id, uint64 indexed actorId, uint128 gross, uint128 fee, bytes32 sourceDigest)",
  "event Paid(bytes32 indexed id, uint64 indexed actorId, address indexed destination, uint64 version, uint128 gross, uint128 net, uint128 fee)",
  "event MonthlyReserved(uint32 indexed period, bytes32 allocationDigest, bytes32 allocationRoot, uint128 wholeGross, uint128 remainingGross, uint32 count, uint256 sourceSequence)",
  "event MonthlyCommitted(uint32 indexed period, bytes32 allocationRoot, uint128 gross, uint256 awards)",
  "event MonthPledged(uint32 indexed period, uint128 amount)",
  "event IdentityAuthorityRotationProposed(address indexed current, address indexed proposed, uint64 effectiveAt)",
  "event IdentityAuthorityRotated(address indexed previous, address indexed current)",
]);

const between = (minimum: bigint, maximum: bigint) => Schema.BigInt.check(Schema.isBetweenBigInt({ minimum, maximum }));
const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}` as Bytes32;
const address = (value: bigint) => `0x${value.toString(16).padStart(40, "0")}` as EvmAddress;
const vault = adapterVectors.vault as EvmAddress;

const emitted = Schema.Struct({
  block: between(0n, 1n << 40n),
  index: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 500 })),
  id: between(1n, U256_MAX),
  actor: between(1n, U64_MAX),
  gross: between(1n, U128_MAX),
  feeSeed: between(0n, U128_MAX),
  destination: between(1n, (1n << 160n) - 1n),
  version: between(1n, U64_MAX),
  kind: Schema.Literals(["AwardCommitted", "Paid", "MonthlyReserved"]),
});

type Emitted = typeof emitted.Type;

const logOf = (value: Emitted): { readonly log: EscrowLog; readonly expected: unknown } => {
  const fee = value.feeSeed % (value.gross + 1n);
  const position = { address: vault, blockNumber: value.block, blockHash: word(value.block + 1n), transactionHash: word(value.id), logIndex: value.index, removed: false };
  if (value.kind === "AwardCommitted") {
    const topics = encodeEventTopics({ abi: independent, eventName: "AwardCommitted", args: { id: word(value.id), actorId: value.actor } });
    const data = encodeAbiParameters([{ type: "uint128" }, { type: "uint128" }, { type: "bytes32" }], [value.gross, fee, word(value.version)]);
    return { log: { ...position, topics: topics as ReadonlyArray<Hex>, data }, expected: { name: "AwardCommitted", id: word(value.id), actor: value.actor, gross: value.gross, fee, sourceDigest: word(value.version) } };
  }
  if (value.kind === "Paid") {
    const topics = encodeEventTopics({ abi: independent, eventName: "Paid", args: { id: word(value.id), actorId: value.actor, destination: address(value.destination) } });
    const data = encodeAbiParameters([{ type: "uint64" }, { type: "uint128" }, { type: "uint128" }, { type: "uint128" }], [value.version, value.gross, value.gross - fee, fee]);
    return { log: { ...position, topics: topics as ReadonlyArray<Hex>, data }, expected: { name: "Paid", id: word(value.id), actor: value.actor, destination: address(value.destination), version: value.version, gross: value.gross, net: value.gross - fee, fee } };
  }
  const monthIndex = Number(value.version % 96_000n);
  const period = (2000 + Math.floor(monthIndex / 12)) * 100 + (monthIndex % 12) + 1;
  const remaining = fee === 0n ? 0n : fee;
  const count = remaining === 0n ? 0 : Number(value.actor % 0xffff_fffen) + 1;
  const topics = encodeEventTopics({ abi: independent, eventName: "MonthlyReserved", args: { period } });
  const data = encodeAbiParameters([{ type: "bytes32" }, { type: "bytes32" }, { type: "uint128" }, { type: "uint128" }, { type: "uint32" }, { type: "uint256" }], [word(value.id), word(value.destination), value.gross, remaining, count, value.feeSeed]);
  return { log: { ...position, topics: topics as ReadonlyArray<Hex>, data }, expected: { name: "MonthlyReserved", period, allocationDigest: word(value.id), allocationRoot: word(value.destination), wholeGross: value.gross, remainingGross: remaining, count, sourceSequence: value.feeSeed } };
};

const stringify = (_key: string, value: unknown) => (typeof value === "bigint" ? value.toString() : value);

const describe = (decoded: DecodedLog) => (decoded.kind === "event" ? { at: [decoded.at.block, decoded.at.index], event: decoded.event } : { at: [decoded.at.block, decoded.at.index], kind: decoded.kind });

export const encodedEventsDecodeInCanonicalOrder = contract({
  input: Schema.Array(emitted).check(Schema.isMaxLength(12)),
  run: (values) => decodeEscrowLogs(vault, [...values].reverse().map((value) => logOf(value).log)).map(describe),
  invariant: (values, decoded) => {
    const ordered = [...values].reverse().map((value, order) => ({ value, order })).sort((left, right) => (left.value.block === right.value.block ? left.value.index - right.value.index || left.order - right.order : left.value.block < right.value.block ? -1 : 1));
    const expected = ordered.map(({ value }, position) => {
      const previous = ordered[position - 1]?.value;
      const at = [value.block, value.index];
      return previous !== undefined && previous.block === value.block && previous.index === value.index ? { at, kind: "malformed" } : { at, event: logOf(value).expected };
    });
    return JSON.stringify(decoded, stringify) === JSON.stringify(expected, stringify);
  },
});


// spec/contracts/evmEscrow.md, "The period is YYYYMM in UTC, year 2000 to 9999"; spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature"
const calendarPeriod = (period: number) => period >= 200001 && period <= 999912 && period % 100 >= 1 && period % 100 <= 12;

const monthlyPeriod = Schema.Struct({
  period: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 0xffff_ffff })),
  root: between(0n, U256_MAX),
  amount: between(0n, U128_MAX),
  awards: between(0n, U256_MAX),
  kind: Schema.Literals(["MonthlyCommitted", "MonthPledged"]),
});

export const monthlyEventsCarryCalendarPeriods = contract({
  input: monthlyPeriod,
  run: (value) => {
    const position = { address: vault, blockNumber: 7n, blockHash: word(8n), transactionHash: word(9n), logIndex: 0, removed: false };
    if (value.kind === "MonthlyCommitted") {
      const topics = encodeEventTopics({ abi: independent, eventName: "MonthlyCommitted", args: { period: value.period } });
      const data = encodeAbiParameters([{ type: "bytes32" }, { type: "uint128" }, { type: "uint256" }], [word(value.root), value.amount, value.awards]);
      return decodeEscrowLogs(vault, [{ ...position, topics: topics as ReadonlyArray<Hex>, data }]).map(describe);
    }
    const topics = encodeEventTopics({ abi: independent, eventName: "MonthPledged", args: { period: value.period } });
    const data = encodeAbiParameters([{ type: "uint128" }], [value.amount]);
    return decodeEscrowLogs(vault, [{ ...position, topics: topics as ReadonlyArray<Hex>, data }]).map(describe);
  },
  invariant: (value, decoded) => {
    const at = [7n, 0];
    const expected =
      value.kind === "MonthlyCommitted"
        ? calendarPeriod(value.period) && value.root !== 0n && value.awards > 0n
          ? [{ at, event: { name: "MonthlyCommitted", period: value.period, allocationRoot: word(value.root), gross: value.amount, awards: value.awards } }]
          : [{ at, kind: "malformed" }]
        : calendarPeriod(value.period) && value.amount > 0n
          ? [{ at, event: { name: "MonthPledged", period: value.period, amount: value.amount } }]
          : [{ at, kind: "malformed" }];
    return JSON.stringify(decoded, stringify) === JSON.stringify(expected, stringify);
  },
});

const rotation = Schema.Struct({
  current: between(0n, (1n << 160n) - 1n),
  next: between(0n, (1n << 160n) - 1n),
  effectiveAt: between(0n, U64_MAX),
  kind: Schema.Literals(["IdentityAuthorityRotationProposed", "IdentityAuthorityRotated"]),
});

export const rotationEventsNameTwoDistinctAuthorities = contract({
  input: rotation,
  run: (value) => {
    const position = { address: vault, blockNumber: 7n, blockHash: word(8n), transactionHash: word(9n), logIndex: 0, removed: false };
    if (value.kind === "IdentityAuthorityRotationProposed") {
      const topics = encodeEventTopics({ abi: independent, eventName: "IdentityAuthorityRotationProposed", args: { current: address(value.current), proposed: address(value.next) } });
      const data = encodeAbiParameters([{ type: "uint64" }], [value.effectiveAt]);
      return decodeEscrowLogs(vault, [{ ...position, topics: topics as ReadonlyArray<Hex>, data }]).map(describe);
    }
    const topics = encodeEventTopics({ abi: independent, eventName: "IdentityAuthorityRotated", args: { previous: address(value.current), current: address(value.next) } });
    return decodeEscrowLogs(vault, [{ ...position, topics: topics as ReadonlyArray<Hex>, data: "0x" as Hex }]).map(describe);
  },
  invariant: (value, decoded) => {
    const at = [7n, 0];
    const distinct = value.current !== 0n && value.next !== 0n && value.current !== value.next;
    const expected =
      value.kind === "IdentityAuthorityRotationProposed"
        ? distinct && value.effectiveAt > 0n
          ? [{ at, event: { name: "IdentityAuthorityRotationProposed", current: address(value.current), proposed: address(value.next), effectiveAt: value.effectiveAt } }]
          : [{ at, kind: "malformed" }]
        : distinct
          ? [{ at, event: { name: "IdentityAuthorityRotated", previous: address(value.current), current: address(value.next) } }]
          : [{ at, kind: "malformed" }];
    return JSON.stringify(decoded, stringify) === JSON.stringify(expected, stringify);
  },
});
