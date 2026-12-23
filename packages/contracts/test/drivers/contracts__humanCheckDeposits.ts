// spec/contracts/humanCheckDeposits.md, "Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused"; spec/contracts/humanCheckDeposits.md, "Only the owner pauses and unpauses new deposits, rotates the resolver and hands over ownership, and none of these moves a deposit"; spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"; spec/contracts/humanCheckDeposits.md, "A payout lands with its payee, or is credited to that payee when the token refuses it"; spec/contracts/humanCheckDeposits.md, "Before delivery the requester assigns a checker and may revoke at once for the whole fee"; spec/contracts/humanCheckDeposits.md, "After delivery the requester releases or disputes within 72 hours, and with no dispute anyone collects the split"; spec/contracts/humanCheckDeposits.md, "The resolver settles only a disputed deposit, and only to a whole refund or the fixed split"
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { type Account, type Anvil, anvil, artifact, forgeBuild, refuseMainnet } from "@repo/platform/testing/chains";
import { type Address, type Hex, type PublicClient, createPublicClient, encodeDeployData, encodeFunctionData, getContractAddress, http, isAddressEqual, parseAbi, parseSignature, toHex, zeroAddress, zeroHash } from "viem";
import { sign } from "viem/accounts";
import type { Driver, Options } from "../../gen/contracts__humanCheckDeposits.conformance.ts";
import type { DepositState, Deposits, Event } from "../../gen/contracts__humanCheckDeposits.ts";
import { Unrepresentable, submit, uint, word, wordName } from "../support/anvil.ts";

const names = ["stranger", "owner", "requester", "checker", "resolver", "token", "feeWallet", "owner2", "payee"] as const;
type Name = (typeof names)[number];
const isName = (value: unknown): value is Name => names.some((name) => name === value);

const depositsAbi = parseAbi([
  "struct Deposit { address requester; uint64 openedAt; uint16 shareBps; uint8 state; address checker; uint64 assignedAt; uint64 deliveredAt; uint128 amount; bytes32 checkId; bytes32 reportDigest; bytes32 reasonDigest; }",
  "constructor(address token_, address feeWallet_, address owner_, address resolver_)",
  "function setDepositsPaused(bool paused)",
  "function setResolver(address next)",
  "function transferOwnership(address newOwner)",
  "function acceptOwnership()",
  "function deposit(bytes32 checkId, uint128 amount, uint16 shareBps) returns (bytes32)",
  "function depositWithPermit(bytes32 checkId, uint128 amount, uint16 shareBps, uint256 deadline, uint8 v, bytes32 r, bytes32 s) returns (bytes32)",
  "function assignChecker(bytes32 id, address checker)",
  "function reopen(bytes32 id)",
  "function revoke(bytes32 id)",
  "function expire(bytes32 id)",
  "function deliver(bytes32 id, bytes32 reportDigest)",
  "function release(bytes32 id)",
  "function dispute(bytes32 id, bytes32 reasonDigest)",
  "function collect(bytes32 id)",
  "function resolve(bytes32 id, bool refundRequester)",
  "function withdrawCredit(address payee)",
  "function sweepFees()",
  "function depositIdOf(address requester, bytes32 checkId) pure returns (bytes32)",
  "function deposits(bytes32 id) view returns (Deposit)",
  "function token() view returns (address)",
  "function feeWallet() view returns (address)",
  "function owner() view returns (address)",
  "function pendingOwner() view returns (address)",
  "function resolver() view returns (address)",
  "function depositsPaused() view returns (bool)",
  "function creditOf(address who) view returns (uint256)",
  "function feeOwed() view returns (uint256)",
]);

const tokenAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address who, uint256 amount) returns (bool)",
  "function setBlocked(address who, bool value)",
  "function setMode(uint8 value)",
  "function balanceOf(address who) view returns (uint256)",
  "function nonces(address who) view returns (uint256)",
  "function permitDigest(address owner, address spender, uint256 value, uint256 nonce, uint256 deadline) view returns (bytes32)",
]);

const states: readonly DepositState[] = ["None", "Open", "Assigned", "Delivered", "Disputed", "Released", "Collected", "Revoked", "Expired", "Refunded", "Split"];
const evmRoot = fileURLToPath(new URL("../../evm/", import.meta.url));
const minted = 10n * 500_000_000n;

interface Fixture extends AsyncDisposable {
  readonly chain: Anvil;
  readonly client: PublicClient;
  readonly accounts: Readonly<Record<Name, Account>>;
  readonly token: Address;
  readonly depositsBytecode: Hex;
  readonly base: bigint;
  reset(): Promise<void>;
}

interface Walk {
  now: number;
  deposits: Address | undefined;
  depositId: Hex | undefined;
  blocked: { requester: boolean; checker: boolean; feeWallet: boolean };
  blockedOnChain: Set<Address>;
}

export type Observed = Pick<Deposits,
  | "deployed" | "token" | "feeWallet" | "owner" | "pendingOwner" | "resolver" | "depositsPaused" | "state" | "requester" | "checkId"
  | "checker" | "amount" | "shareBps" | "openedAt" | "assignedAt" | "deliveredAt" | "reportDigest" | "reasonDigest" | "balance"
  | "requesterCredit" | "checkerCredit" | "feeOwed">;

const freshWalk = (): Walk => ({
  now: 1,
  deposits: undefined,
  depositId: undefined,
  blocked: { requester: false, checker: false, feeWallet: false },
  blockedOnChain: new Set(),
});

let fixture: Fixture | undefined;
let walk: Walk = freshWalk();

const ready = (): Fixture => {
  if (fixture === undefined) throw new Error("the human-check deposits driver was not reset before its first event");
  return fixture;
};

async function launch(): Promise<Fixture> {
  const chain = await anvil({ chainId: 31337, timestamp: 1_790_000_000 });
  await refuseMainnet({ url: chain.url, family: "evm" });
  if (chain.accounts.length < names.length) throw new Error(`anvil offers ${chain.accounts.length} accounts; the driver names ${names.length}`);
  const accounts = Object.fromEntries(names.map((name, index) => [name, chain.accounts[index]])) as Record<Name, Account>;
  const build = await forgeBuild(evmRoot, ["src/HumanCheckDeposits.sol", "test/HumanCheckToken.sol"]);
  const tokenArtifact = await artifact(`${build.out}/HumanCheckToken.sol/HumanCheckToken.json`);
  const depositsBytecode = (await artifact(`${build.out}/HumanCheckDeposits.sol/HumanCheckDeposits.json`)).bytecode;
  await build.close();
  const deployed = await chain.transact({ from: accounts.token.address, data: tokenArtifact.bytecode });
  if (deployed.status !== "success" || deployed.contractAddress === undefined) throw new Error("deploying the human-check test token reverted");
  const token = deployed.contractAddress;
  for (const name of names) {
    const mint = await chain.transact({ from: accounts.token.address, to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: "mint", args: [accounts[name].address, minted] }) });
    if (mint.status !== "success") throw new Error(`minting the human-check test token for ${name} reverted`);
  }
  const client = createPublicClient({ transport: http(chain.url) });
  const snapshotTime = (await client.getBlock({ blockTag: "latest" })).timestamp;
  let snapshot = await chain.snapshot();
  return {
    chain,
    client,
    accounts,
    token,
    depositsBytecode,
    base: snapshotTime + 10n,
    reset: async () => {
      await chain.revert(snapshot);
      await chain.rpc("evm_setTime", [toHex(snapshotTime)]);
      snapshot = await chain.snapshot();
    },
    [Symbol.asyncDispose]: () => chain.close(),
  };
}

const at = (): bigint => ready().base + BigInt(walk.now);

const accountOf = (by: unknown): Account => {
  if (!isName(by)) throw new Unrepresentable(`no human-check fixture account sends as ${JSON.stringify(by)}`);
  return ready().accounts[by];
};

const addressOf = async (name: string): Promise<Address> => {
  if (name === "") return zeroAddress;
  if (name === "contract") {
    if (walk.deposits !== undefined) return walk.deposits;
    const from = ready().accounts.stranger.address;
    return getContractAddress({ from, nonce: BigInt(await ready().client.getTransactionCount({ address: from })) });
  }
  if (name === "usdc") return ready().token;
  return accountOf(name).address;
};

const nameOf = (address: Address): string => {
  if (isAddressEqual(address, zeroAddress)) return "";
  if (walk.deposits !== undefined && isAddressEqual(address, walk.deposits)) return "contract";
  if (isAddressEqual(address, ready().token)) return "usdc";
  const found = names.find((name) => isAddressEqual(ready().accounts[name].address, address));
  if (found === undefined) throw new Error(`the deposits contract names an unknown address ${address}`);
  return found;
};

const digest = (text: string): Hex => (text === "" ? zeroHash : word(text));
const relative = (stamp: bigint): number => (stamp === 0n ? 0 : Number(stamp - ready().base));

async function call(from: Address, to: Address, data: Hex): Promise<boolean> {
  return (await submit(ready(), from, { to, data }, at())).status === "success";
}

async function setup(to: Address, data: Hex): Promise<void> {
  if (!(await call(ready().accounts.token.address, to, data))) throw new Error(`a fixture step ${data.slice(0, 10)} reverted`);
}

async function record() {
  const deposits = walk.deposits;
  if (deposits === undefined || walk.depositId === undefined) return undefined;
  return ready().client.readContract({ address: deposits, abi: depositsAbi, functionName: "deposits", args: [walk.depositId] });
}

async function syncBlocked(): Promise<void> {
  const deposits = walk.deposits;
  if (deposits === undefined) return;
  const held = await record();
  const feeWallet = await ready().client.readContract({ address: deposits, abi: depositsAbi, functionName: "feeWallet" });
  const wanted = new Set<Address>();
  if (walk.blocked.requester && held !== undefined) wanted.add(held.requester);
  if (walk.blocked.checker && held !== undefined && !isAddressEqual(held.checker, zeroAddress)) wanted.add(held.checker);
  if (walk.blocked.feeWallet) wanted.add(feeWallet);
  for (const address of walk.blockedOnChain) {
    if (![...wanted].some((other) => isAddressEqual(other, address))) await setup(ready().token, encodeFunctionData({ abi: tokenAbi, functionName: "setBlocked", args: [address, false] }));
  }
  for (const address of wanted) {
    if (![...walk.blockedOnChain].some((other) => isAddressEqual(other, address))) await setup(ready().token, encodeFunctionData({ abi: tokenAbi, functionName: "setBlocked", args: [address, true] }));
  }
  walk.blockedOnChain = wanted;
}

async function deploy(event: Extract<Event, { type: "deploy" }>): Promise<boolean> {
  if (walk.deposits !== undefined) return false;
  const f = ready();
  const data = encodeDeployData({
    abi: depositsAbi,
    bytecode: f.depositsBytecode,
    args: [await addressOf(event.token), await addressOf(event.feeWallet), await addressOf(event.owner), await addressOf(event.resolver)],
  });
  const receipt = await submit(f, f.accounts.stranger.address, { data }, at());
  if (receipt.status !== "success" || receipt.contractAddress == null) return false;
  walk.deposits = receipt.contractAddress;
  return true;
}

async function send(event: Extract<Event, { type: "deposit" | "depositWithPermit" }>, from: Account, deposits: Address, checkId: Hex, amount: bigint, shareBps: number): Promise<boolean> {
  const f = ready();
  if (!(await call(from.address, f.token, encodeFunctionData({ abi: tokenAbi, functionName: "approve", args: [deposits, uint(event.allowance, 256)] })))) throw new Error("approving the deposits contract reverted");
  const short = event.received !== event.amount;
  if (short) await setup(f.token, encodeFunctionData({ abi: tokenAbi, functionName: "setMode", args: [1] }));
  let data: Hex;
  if (event.type === "deposit") {
    data = encodeFunctionData({ abi: depositsAbi, functionName: "deposit", args: [checkId, amount, shareBps] });
  } else {
    const deadline = at() + 3_600n;
    const nonce = await f.client.readContract({ address: f.token, abi: tokenAbi, functionName: "nonces", args: [from.address] });
    const hash = await f.client.readContract({ address: f.token, abi: tokenAbi, functionName: "permitDigest", args: [from.address, deposits, amount, nonce, deadline] });
    const key = event.permitApplied ? from.privateKey : (from.address === f.accounts.owner.address ? f.accounts.stranger : f.accounts.owner).privateKey;
    const signature = parseSignature(await sign({ hash, privateKey: key, to: "hex" }));
    data = encodeFunctionData({ abi: depositsAbi, functionName: "depositWithPermit", args: [checkId, amount, shareBps, deadline, Number(signature.v ?? 27n), signature.r, signature.s] });
  }
  const accepted = await call(from.address, deposits, data);
  if (short) await setup(f.token, encodeFunctionData({ abi: tokenAbi, functionName: "setMode", args: [0] }));
  return accepted;
}

async function deposit(event: Extract<Event, { type: "deposit" | "depositWithPermit" }>, by: unknown): Promise<boolean> {
  const deposits = walk.deposits;
  if (deposits === undefined) return false;
  const f = ready();
  const from = accountOf(by);
  const amount = uint(event.amount, 128);
  const shareBps = Number(uint(event.shareBps, 16));
  const checkId = digest(event.checkId);
  const slot = await f.client.readContract({ address: deposits, abi: depositsAbi, functionName: "depositIdOf", args: [from.address, checkId] });
  if (walk.depositId !== undefined && slot !== walk.depositId) {
    const [before, held] = [await f.chain.snapshot(), await record()];
    await send(event, from, deposits, checkId, amount, shareBps);
    if (!isDeepStrictEqual(await record(), held)) throw new Error("another requester's or check's deposit changed the deposit the walk holds");
    await f.chain.revert(before);
    return false;
  }
  const accepted = await send(event, from, deposits, checkId, amount, shareBps);
  if (accepted) walk.depositId = slot;
  return accepted;
}

async function onDeposit(by: unknown, build: (id: Hex) => Hex): Promise<boolean> {
  const deposits = walk.deposits;
  if (deposits === undefined) return false;
  const id = walk.depositId ?? digest("no-deposit");
  return call(accountOf(by).address, deposits, build(id));
}

async function onContract(by: unknown, data: Hex): Promise<boolean> {
  const deposits = walk.deposits;
  if (deposits === undefined) return false;
  return call(accountOf(by).address, deposits, data);
}

function setBlocked(event: Extract<Event, { type: "setBlocked" }>, by: unknown): boolean {
  if (walk.deposits === undefined || by !== "token") return false;
  if (event.who !== "requester" && event.who !== "checker" && event.who !== "feeWallet") return false;
  walk.blocked[event.who] = event.blocked;
  return true;
}

async function accepted(event: Event, by: unknown): Promise<boolean> {
  switch (event.type) {
    case "deploy":
      return deploy(event);
    case "tick":
      uint(event.timestamp, 64);
      if (event.timestamp <= walk.now) return false;
      walk.now = event.timestamp;
      return true;
    case "setDepositsPaused":
      return onContract(by, encodeFunctionData({ abi: depositsAbi, functionName: "setDepositsPaused", args: [event.paused] }));
    case "setResolver":
      return onContract(by, encodeFunctionData({ abi: depositsAbi, functionName: "setResolver", args: [await addressOf(event.resolver)] }));
    case "transferOwnership":
      return onContract(by, encodeFunctionData({ abi: depositsAbi, functionName: "transferOwnership", args: [await addressOf(event.newOwner)] }));
    case "acceptOwnership":
      return onContract(by, encodeFunctionData({ abi: depositsAbi, functionName: "acceptOwnership" }));
    case "deposit":
    case "depositWithPermit":
      return deposit(event, by);
    case "setBlocked":
      return setBlocked(event, by);
    case "withdrawCredit":
      return onContract(by, encodeFunctionData({ abi: depositsAbi, functionName: "withdrawCredit", args: [await addressOf(event.payee)] }));
    case "sweepFees":
      return onContract(by, encodeFunctionData({ abi: depositsAbi, functionName: "sweepFees" }));
    case "assignChecker": {
      const checker = await addressOf(event.checker);
      return onDeposit(by, (id) => encodeFunctionData({ abi: depositsAbi, functionName: "assignChecker", args: [id, checker] }));
    }
    case "reopen":
    case "revoke":
    case "expire":
    case "release":
    case "collect":
      return onDeposit(by, (id) => encodeFunctionData({ abi: depositsAbi, functionName: event.type, args: [id] }));
    case "deliver":
      return onDeposit(by, (id) => encodeFunctionData({ abi: depositsAbi, functionName: "deliver", args: [id, digest(event.reportDigest)] }));
    case "dispute":
      return onDeposit(by, (id) => encodeFunctionData({ abi: depositsAbi, functionName: "dispute", args: [id, digest(event.reasonDigest)] }));
    case "resolve":
      return onDeposit(by, (id) => encodeFunctionData({ abi: depositsAbi, functionName: "resolve", args: [id, event.refund] }));
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}

const undeployed: Observed = {
  deployed: false, token: "", feeWallet: "", owner: "", pendingOwner: "", resolver: "", depositsPaused: true, state: "None",
  requester: "", checkId: "", checker: "", amount: 0, shareBps: 0, openedAt: 0, assignedAt: 0, deliveredAt: 0, reportDigest: "",
  reasonDigest: "", balance: 0, requesterCredit: 0, checkerCredit: 0, feeOwed: 0,
};

async function observe(): Promise<Observed> {
  const deposits = walk.deposits;
  if (deposits === undefined) return undeployed;
  const f = ready();
  const read = <N extends "token" | "feeWallet" | "owner" | "pendingOwner" | "resolver">(functionName: N) =>
    f.client.readContract({ address: deposits, abi: depositsAbi, functionName });
  const [token, feeWallet, owner, pendingOwner, resolver, depositsPaused, feeOwed, balance, held] = await Promise.all([
    read("token"), read("feeWallet"), read("owner"), read("pendingOwner"), read("resolver"),
    f.client.readContract({ address: deposits, abi: depositsAbi, functionName: "depositsPaused" }),
    f.client.readContract({ address: deposits, abi: depositsAbi, functionName: "feeOwed" }),
    f.client.readContract({ address: f.token, abi: tokenAbi, functionName: "balanceOf", args: [deposits] }),
    record(),
  ]);
  const creditOf = (who: Address) => f.client.readContract({ address: deposits, abi: depositsAbi, functionName: "creditOf", args: [who] });
  const state = held === undefined ? "None" : states[held.state];
  if (state === undefined) throw new Error(`the deposits contract reports an unknown state ${held?.state}`);
  return {
    deployed: true,
    token: nameOf(token),
    feeWallet: nameOf(feeWallet),
    owner: nameOf(owner),
    pendingOwner: nameOf(pendingOwner),
    resolver: nameOf(resolver),
    depositsPaused,
    state,
    requester: held === undefined ? "" : nameOf(held.requester),
    checkId: held === undefined ? "" : wordName(held.checkId),
    checker: held === undefined ? "" : nameOf(held.checker),
    amount: held === undefined ? 0 : Number(held.amount),
    shareBps: held === undefined ? 0 : held.shareBps,
    openedAt: held === undefined ? 0 : relative(held.openedAt),
    assignedAt: held === undefined ? 0 : relative(held.assignedAt),
    deliveredAt: held === undefined ? 0 : relative(held.deliveredAt),
    reportDigest: held === undefined ? "" : wordName(held.reportDigest),
    reasonDigest: held === undefined ? "" : wordName(held.reasonDigest),
    balance: Number(balance),
    requesterCredit: held === undefined ? 0 : Number(await creditOf(held.requester)),
    checkerCredit: held === undefined || isAddressEqual(held.checker, zeroAddress) ? 0 : Number(await creditOf(held.checker)),
    feeOwed: Number(feeOwed),
  };
}

export function depositsView(d: Deposits): Observed {
  return {
    deployed: d.deployed, token: d.token, feeWallet: d.feeWallet, owner: d.owner, pendingOwner: d.pendingOwner, resolver: d.resolver,
    depositsPaused: d.depositsPaused, state: d.state, requester: d.requester, checkId: d.checkId, checker: d.checker, amount: d.amount,
    shareBps: d.shareBps, openedAt: d.openedAt, assignedAt: d.assignedAt, deliveredAt: d.deliveredAt, reportDigest: d.reportDigest,
    reasonDigest: d.reasonDigest, balance: d.balance, requesterCredit: d.requesterCredit,
    checkerCredit: d.checker === "" ? 0 : d.checkerCredit, feeOwed: d.feeOwed,
  };
}

export const driver: Driver<Observed> & AsyncDisposable = {
  reset: async () => {
    fixture ??= await launch();
    await fixture.reset();
    walk = freshWalk();
  },
  dispatch: async (_key, event, by) => {
    await syncBlocked();
    return (await accepted(event, by)) ? "accepted" : "refused";
  },
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await fixture?.[Symbol.asyncDispose]();
    fixture = undefined;
  },
};

export const options: Options<Observed> = { view: depositsView, keys: ["deposit"], walks: 25, steps: 24 };
