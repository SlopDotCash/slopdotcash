// spec/contracts/evmPrize.md, "The factory is deployed once on Base with USDC or on Robinhood Chain with USDG, with four separate keys and a new fee recipient"; spec/contracts/evmPrize.md, "Every credited unit stays in exactly one bucket and the token balance covers them all"; spec/contracts/evmPrize.md, "Anyone proposes the split signer's attested split once the window has ended, at least 72 hours before the backstop, and only a split that will commit"; spec/contracts/evmPrize.md, "The identity authority binds a wallet that co-signed the exact binding, a replacement waits three days, and the sponsor cannot cancel an active binding before the payout deadline"; spec/contracts/evmPrize.md, "Simulation samples cover both chains, both rules, the lock, the review, the backstop, the freeze and replacements"
import { type Address, BaseError, ContractFunctionRevertedError, type Hex, encodeFunctionData, isAddressEqual, zeroAddress } from "viem";
import type { Driver, Options } from "../../gen/contracts__evmPrize.conformance.ts";
import type { AwardRule, Event } from "../../gen/contracts__evmPrize.ts";
import { tokenAbi } from "../support/anvil.ts";
import {
  type Observed,
  type PrizeFixture,
  type PrizeRole,
  type PrizeWalk,
  Unrepresentable,
  advancePrizeTime,
  chainTime,
  deployPrizeFactory,
  deployPrizeFactoryAbi,
  digestOf,
  erc20BalanceAbi,
  freshPrizeWalk,
  isPrizeRole,
  launchPrize,
  neverSpec,
  observePrize,
  prizeAwardId,
  prizeAwardRoot,
  prizeEntry,
  prizeFactoryAbi,
  prizeIdWord,
  prizeRoles,
  prizeVaultAbi,
  prizeView,
  rebindDelay,
  sendPrize,
  shortTransferring,
  signPrizeBinding,
  signPrizePicks,
  signPrizeSplit,
  small,
  splitRootOf,
  submitPrize,
  tokenNames,
  uint,
} from "../support/prizeState.ts";

let fixture: PrizeFixture | undefined;
let walk: PrizeWalk = freshPrizeWalk();

const ready = (): PrizeFixture => {
  if (fixture === undefined) throw new Error("the prize driver was not reset before its first event");
  return fixture;
};

const sender = (by: unknown): Address => {
  if (!isPrizeRole(by)) throw new Unrepresentable(`no prize fixture account sends as ${JSON.stringify(by)}`);
  return ready().accounts[by].address;
};

const anyone = new Set<Event["type"]>([
  "deployFactory", "tick", "executeIdentityRotation", "executeSplitSignerRotation",
  "deposit", "transferIn", "proposeSplit", "commitSplitChunk", "pay", "claimFees",
]);

const senderOf = (event: Event, by: unknown): Address =>
  (anyone.has(event.type) ? (isPrizeRole(by) ? ready().accounts[by].address : ready().accounts.other.address) : sender(by));

const roleAddress = (name: string): Address => {
  if (name === "") return zeroAddress;
  if (name === "oldFees") return ready().oldFeeRecipient;
  if (!isPrizeRole(name)) throw new Unrepresentable(`no prize fixture account is named ${JSON.stringify(name)}`);
  return ready().accounts[name].address;
};

const tokenAddress = (name: string): Address => {
  if (name === "") return zeroAddress;
  if (name === "usdc" || name === "usdg" || name === "other") return ready().tokens[name];
  throw new Unrepresentable(`no prize test token is named ${JSON.stringify(name)}`);
};

const keyOf = (address: Address): Hex | undefined => {
  const role = prizeRoles.find((candidate) => isAddressEqual(ready().accounts[candidate].address, address));
  return role === undefined ? undefined : ready().accounts[role].privateKey;
};

const keyOtherThan = (address: Address): Hex => {
  const role = (["other", "wallet", "deployer"] as const satisfies readonly PrizeRole[]).find((candidate) =>
    !isAddressEqual(ready().accounts[candidate].address, address),
  );
  return ready().accounts[role ?? "deployer"].privateKey;
};

const ruleCode: Readonly<Record<AwardRule, number>> = { Split: 0, SponsorPicks: 1 };

const toFactory = (from: Address, data: Hex) =>
  walk.factory === undefined ? Promise.resolve(false) : sendPrize(ready(), from, { to: walk.factory, data }, walk.now);

const toVault = (from: Address, build: (vault: Address) => Promise<Hex> | Hex): Promise<boolean> => {
  const vault = walk.vault;
  if (vault === undefined) return Promise.resolve(false);
  return Promise.resolve(build(vault)).then((data) => sendPrize(ready(), from, { to: vault, data }, walk.now));
};

async function deployFactory(event: Extract<Event, { type: "deployFactory" }>, from: Address): Promise<boolean> {
  if (walk.factory !== undefined) return false;
  const f = ready();
  const chainId = uint(event.chain, 256);
  let canonicalToken: Address;
  try {
    canonicalToken = await f.client.readContract({
      address: f.deployScript,
      abi: deployPrizeFactoryAbi,
      functionName: "stablecoin",
      args: [chainId],
    });
  } catch (error) {
    if (error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionRevertedError) !== null) {
      return false;
    }
    throw error;
  }
  const token = isAddressEqual(canonicalToken, f.baseUsdc)
    ? f.tokens.usdc
    : isAddressEqual(canonicalToken, f.robinhoodUsdg)
      ? f.tokens.usdg
      : undefined;
  if (token === undefined) return false;
  const feeRecipient = roleAddress(event.feeRecipient);
  if (isAddressEqual(feeRecipient, f.oldFeeRecipient)) return false;
  const data = deployPrizeFactory(f, [
    roleAddress(event.registrar),
    roleAddress(event.identity),
    roleAddress(event.signer),
    feeRecipient,
    uint(event.delay, 64),
    [token],
  ]);
  const receipt = await submitPrize(f, from, { data }, walk.now);
  if (receipt.status !== "success" || receipt.contractAddress == null) return false;
  walk.factory = receipt.contractAddress;
  return true;
}

async function createPrize(event: Extract<Event, { type: "createPrize" }>, from: Address): Promise<boolean> {
  if (walk.factory === undefined || walk.vault !== undefined) return false;
  const f = ready();
  const data = encodeFunctionData({
    abi: prizeFactoryAbi,
    functionName: "createPrize",
    args: [
      prizeIdWord(event.prizeId),
      tokenAddress(event.token),
      chainTime(event.windowStart),
      chainTime(event.windowEnd),
      chainTime(event.payoutDeadline),
      ruleCode[event.rule],
      uint(event.stated, 128),
    ],
  });
  const receipt = await submitPrize(f, from, { to: walk.factory, data }, walk.now);
  if (receipt.status !== "success") return false;
  const created = await f.client.getContractEvents({
    address: walk.factory,
    abi: prizeFactoryAbi,
    eventName: "PrizeCreated",
    fromBlock: receipt.blockNumber,
    toBlock: receipt.blockNumber,
    strict: true,
  });
  const vault = created.find((log) => log.transactionHash === receipt.transactionHash)?.args.vault;
  if (vault === undefined) throw new Error("PrizeFactory.createPrize succeeded without emitting PrizeCreated");
  walk.vault = vault;
  return true;
}

async function createOtherPrize(event: Extract<Event, { type: "createOtherPrize" }>, from: Address, by: unknown): Promise<boolean> {
  if (walk.factory === undefined || typeof by !== "string" || by === "" || event.prizeId <= 0) return false;
  const f = ready();
  const allowed = await Promise.all(
    tokenNames.map(async (name) => ({
      token: f.tokens[name],
      ok: await f.client.readContract({ address: walk.factory!, abi: prizeFactoryAbi, functionName: "allowedToken", args: [f.tokens[name]] }),
    })),
  );
  const usable = allowed.find((item) => item.ok);
  if (usable === undefined) return false;
  const start = chainTime(walk.now);
  const end = start + 1_000n;
  const deadline = end + 14n * 86_400n;
  return toFactory(from, encodeFunctionData({
    abi: prizeFactoryAbi,
    functionName: "createPrize",
    args: [prizeIdWord(event.prizeId), usable.token, start, end, deadline, 0, 100n],
  }));
}

async function deposit(event: Extract<Event, { type: "deposit" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined) return false;
  const f = ready();
  const amount = uint(event.amount, 128);
  const token = await f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "token" });
  if (!(await sendPrize(f, from, { to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: "approve", args: [vault, amount] }) }, walk.now))) {
    throw new Error("approving the prize vault reverted");
  }
  const run = () => sendPrize(f, from, { to: vault, data: encodeFunctionData({ abi: prizeVaultAbi, functionName: "deposit", args: [amount] }) }, walk.now);
  return event.transferExact ? run() : shortTransferring(f, token, walk.now, run);
}

async function transferIn(event: Extract<Event, { type: "transferIn" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined || event.amount <= 0) return false;
  const f = ready();
  const token = await f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "token" });
  return sendPrize(f, from, { to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: "transfer", args: [vault, uint(event.amount, 128)] }) }, walk.now);
}

async function proposeSplit(event: Extract<Event, { type: "proposeSplit" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined || walk.factory === undefined) return false;
  const f = ready();
  const [splitRaw, liveSigner] = await Promise.all([
    f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "split" }),
    f.client.readContract({ address: walk.factory, abi: prizeFactoryAbi, functionName: "splitSigner" }),
  ]);
  const round = splitRaw[3] + 1;
  const solChunks = event.chunks.map((chunk) => chunk.map(prizeEntry));
  const total = event.chunks.flat().reduce((sum, item) => sum + uint(item.gross, 128), 0n);
  if (total >= 1n << 128n) throw new Unrepresentable("split total exceeds uint128");
  const entryCount = small(event.chunks.flat().length, 32);
  const root = splitRootOf(event.chunks);
  const key = (event.attested ? keyOf(liveSigner) : undefined) ?? keyOtherThan(liveSigner);
  const attestation = await signPrizeSplit(key, vault, { root, total, count: entryCount, round });
  const ok = await toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "proposeSplit", args: [solChunks, attestation] }));
  if (ok) walk.splitChunks = event.chunks.map((chunk) => [...chunk]);
  return ok;
}

async function commitPicks(event: Extract<Event, { type: "commitPicks" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined || walk.factory === undefined) return false;
  const f = ready();
  const liveSigner = await f.client.readContract({ address: walk.factory, abi: prizeFactoryAbi, functionName: "splitSigner" });
  const batch = small(event.batch, 32);
  const solEntries = event.entries.map(prizeEntry);
  const total = event.entries.reduce((sum, item) => sum + uint(item.gross, 128), 0n);
  if (total >= 1n << 128n) throw new Unrepresentable("picks total exceeds uint128");
  const entryCount = small(event.entries.length, 32);
  const root = prizeAwardRoot(event.entries);
  const key = (event.attested ? keyOf(liveSigner) : undefined) ?? keyOtherThan(liveSigner);
  const attestation = await signPrizePicks(key, vault, { root, total, count: entryCount, batch });
  return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "commitPicks", args: [solEntries, batch, attestation] }));
}

async function bindDestination(event: Extract<Event, { type: "bindDestination" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined) return false;
  const f = ready();
  const actorId = uint(event.actor, 64);
  const [, expectedVersion] = await f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "bindings", args: [actorId] });
  const wallet = expectedVersion % 2n === 0n ? f.accounts.wallet : f.altWallet;
  const destination = wallet.address;
  const claimDigest = digestOf(Number(expectedVersion) + 1);
  const expiresAt = chainTime(walk.now) + 3_600n;
  const key = event.walletSigned ? wallet.privateKey : keyOtherThan(destination);
  const sig = await signPrizeBinding(key, vault, { actorId, destination, expectedVersion, claimDigest, expiresAt });
  return toVault(from, () => encodeFunctionData({
    abi: prizeVaultAbi,
    functionName: "bindDestination",
    args: [actorId, destination, expectedVersion, claimDigest, expiresAt, sig],
  }));
}

async function cancelBinding(event: Extract<Event, { type: "cancelBinding" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined) return false;
  const actorId = uint(event.actor, 64);
  const [, version] = await ready().client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "bindings", args: [actorId] });
  return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "cancelBinding", args: [actorId, version] }));
}

async function pay(event: Extract<Event, { type: "pay" }>, from: Address): Promise<boolean> {
  const vault = walk.vault;
  if (vault === undefined) return false;
  const f = ready();
  const id = prizeAwardId(vault, digestOf(event.source));
  const [actorId, gross, fee] = await f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "awards", args: [id] });
  if (actorId !== 0n) await advancePrizeTime(f, walk.now);
  const [destination, version] = actorId === 0n
    ? [zeroAddress, 0n]
    : await f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "payableBinding", args: [actorId] });
  const token = destination === zeroAddress
    ? zeroAddress
    : await f.client.readContract({ address: vault, abi: prizeVaultAbi, functionName: "token" });
  const before = destination === zeroAddress
    ? 0n
    : await f.client.readContract({ address: token, abi: erc20BalanceAbi, functionName: "balanceOf", args: [destination] });
  const ok = await toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "pay", args: [id, version] }));
  if (ok && destination !== zeroAddress) {
    const after = await f.client.readContract({ address: token, abi: erc20BalanceAbi, functionName: "balanceOf", args: [destination] });
    if (after - before !== gross - fee) {
      throw new Error(`pay(${id}) credited ${after - before} to ${destination}, expected ${gross - fee}`);
    }
  }
  return ok;
}

async function accepted(event: Event, from: Address, by: unknown): Promise<boolean> {
  switch (event.type) {
    case "deployFactory":
      return deployFactory(event, from);
    case "tick":
      uint(event.timestamp, 64);
      if (event.timestamp <= walk.now || event.timestamp >= neverSpec - rebindDelay) return false;
      walk.now = event.timestamp;
      return true;
    case "setAllowedToken":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "setAllowedToken", args: [tokenAddress(event.token), event.allowed] }));
    case "proposeIdentityAuthority":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "proposeIdentityAuthority", args: [roleAddress(event.successor)] }));
    case "cancelIdentityRotation":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "cancelIdentityAuthorityRotation" }));
    case "executeIdentityRotation":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "executeIdentityAuthorityRotation" }));
    case "proposeSplitSigner":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "proposeSplitSigner", args: [roleAddress(event.successor)] }));
    case "cancelSplitSignerRotation":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "cancelSplitSignerRotation" }));
    case "executeSplitSignerRotation":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "executeSplitSignerRotation" }));
    case "proposeRegistrar":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "proposeRegistrar", args: [roleAddress(event.successor)] }));
    case "cancelRegistrarTransfer":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "cancelRegistrarTransfer" }));
    case "acceptRegistrar":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "acceptRegistrar" }));
    case "freeze":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "freeze" }));
    case "unfreeze":
      return toFactory(from, encodeFunctionData({ abi: prizeFactoryAbi, functionName: "unfreeze" }));
    case "createPrize":
      return createPrize(event, from);
    case "createOtherPrize":
      return createOtherPrize(event, from, by);
    case "deposit":
      return deposit(event, from);
    case "transferIn":
      return transferIn(event, from);
    case "proposeSplit":
      return proposeSplit(event, from);
    case "objectSplit":
      return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "objectSplit" }));
    case "voidSplit":
      return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "voidSplit" }));
    case "commitSplitChunk":
      return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "commitSplitChunk", args: [uint(event.index, 256), event.entries.map(prizeEntry)] }));
    case "commitPicks":
      return commitPicks(event, from);
    case "bindDestination":
      return bindDestination(event, from);
    case "cancelBinding":
      return cancelBinding(event, from);
    case "voidBinding":
      return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "voidBinding", args: [uint(event.actor, 64)] }));
    case "pay":
      return pay(event, from);
    case "withdrawUnused":
      return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "withdrawUnused", args: [uint(event.gross, 128)] }));
    case "reclaimAward":
      return toVault(from, (vault) => encodeFunctionData({ abi: prizeVaultAbi, functionName: "reclaimAward", args: [prizeAwardId(vault, digestOf(event.source))] }));
    case "claimFees":
      return toVault(from, () => encodeFunctionData({ abi: prizeVaultAbi, functionName: "claimFees" }));
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}

export const driver: Driver<Observed> & AsyncDisposable = {
  reset: async () => {
    fixture ??= await launchPrize();
    await fixture.reset();
    walk = freshPrizeWalk();
  },
  dispatch: async (_key, event, by) => {
    try {
      return (await accepted(event, senderOf(event, by), by)) ? "accepted" : "refused";
    } catch (error) {
      if (error instanceof Unrepresentable) return "refused";
      throw error;
    }
  },
  observe: () => observePrize(ready(), walk),
  [Symbol.asyncDispose]: async () => {
    await fixture?.[Symbol.asyncDispose]();
    fixture = undefined;
  },
};

export const options: Options<Observed> = { view: prizeView, keys: ["prize"], walks: 25, steps: 24 };
