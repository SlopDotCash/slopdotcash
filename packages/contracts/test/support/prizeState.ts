// spec/contracts/evmPrize.md, "The factory is deployed once on Base with USDC or on Robinhood Chain with USDG, with four separate keys and a new fee recipient"; spec/contracts/evmPrize.md, "Every credited unit stays in exactly one bucket and the token balance covers them all"; spec/contracts/evmPrize.md, "Anyone proposes the split signer's attested split once the window has ended, at least 72 hours before the backstop, and only a split that will commit"; spec/contracts/evmPrize.md, "The identity authority binds a wallet that co-signed the exact binding, a replacement waits three days, and the sponsor cannot cancel an active binding before the payout deadline"
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { type Account, type Anvil, anvil, artifact, deploy, forgeBuild, refuseMainnet } from "@repo/platform/testing/chains";
import {
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  concat,
  createPublicClient,
  encodeAbiParameters,
  encodeDeployData,
  encodeFunctionData,
  encodePacked,
  getAddress,
  hashTypedData,
  hexToBigInt,
  http,
  isAddressEqual,
  isHex,
  keccak256,
  pad,
  parseAbi,
  toHex,
  zeroAddress,
  zeroHash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Award, AwardRule, Binding, Chunk, Entry, Prize, PrizeKey, SplitState } from "../../gen/contracts__evmPrize.ts";
import { Unrepresentable, count, digestOf, small, tokenAbi, uint } from "./anvil.ts";

export const prizeRoles = [
  "deployer", "sponsor", "registrar", "attester", "signer", "nextAttester", "fees", "oldFees", "other", "wallet",
] as const;
export type PrizeRole = (typeof prizeRoles)[number];
export const isPrizeRole = (name: unknown): name is PrizeRole => prizeRoles.some((role) => role === name);

export const tokenNames = ["usdc", "usdg", "other"] as const;
type TokenName = (typeof tokenNames)[number];

export const deployPrizeFactoryAbi = parseAbi([
  "function stablecoin(uint256 chain) pure returns (address)",
  "function BASE_USDC() view returns (address)",
  "function ROBINHOOD_USDG() view returns (address)",
  "function OLD_FEE_RECIPIENT() view returns (address)",
]);

const prizeTokenAbi = parseAbi([
  "function setShortBy(uint256 amount)",
]);

export const prizeFactoryAbi = parseAbi([
  "constructor(address registrar_, address identityAuthority_, address splitSigner_, address feeRecipient_, uint64 bindingDelay_, address[] allowedTokens)",
  "function setAllowedToken(address token, bool allowed)",
  "function createPrize(bytes32 prizeId, address token, uint64 windowStart, uint64 windowEnd, uint64 payoutDeadline, uint8 rule, uint128 statedAmount) returns (address)",
  "function freeze()",
  "function unfreeze()",
  "function proposeRegistrar(address next)",
  "function cancelRegistrarTransfer()",
  "function acceptRegistrar()",
  "function proposeIdentityAuthority(address next)",
  "function cancelIdentityAuthorityRotation()",
  "function executeIdentityAuthorityRotation()",
  "function proposeSplitSigner(address next)",
  "function cancelSplitSignerRotation()",
  "function executeSplitSignerRotation()",
  "function registrar() view returns (address)",
  "function pendingRegistrar() view returns (address)",
  "function registrarEffectiveAt() view returns (uint64)",
  "function identityAuthority() view returns (address)",
  "function pendingIdentityAuthority() view returns (address)",
  "function identityAuthorityEffectiveAt() view returns (uint64)",
  "function splitSigner() view returns (address)",
  "function pendingSplitSigner() view returns (address)",
  "function splitSignerEffectiveAt() view returns (uint64)",
  "function frozen() view returns (bool)",
  "function feeRecipient() view returns (address)",
  "function bindingDelay() view returns (uint64)",
  "function allowedToken(address token) view returns (bool)",
  "event PrizeCreated(bytes32 indexed prizeId, address indexed vault, address indexed owner, address token, uint64 windowEnd, uint8 rule)",
]);

export const prizeVaultAbi = parseAbi([
  "struct PrizeAward { uint64 actorId; uint128 gross; bytes32 sourceDigest; }",
  "function deposit(uint128 amount) payable",
  "function bindDestination(uint64 actorId, address destination, uint64 expectedVersion, bytes32 claimDigest, uint64 expiresAt, bytes walletSignature)",
  "function cancelBinding(uint64 actorId, uint64 expectedVersion)",
  "function voidBinding(uint64 actorId)",
  "function pay(bytes32 id, uint64 expectedBindingVersion)",
  "function commitPicks(PrizeAward[] entries, uint32 batch, bytes attestation)",
  "function proposeSplit(PrizeAward[][] chunks, bytes attestation)",
  "function objectSplit()",
  "function voidSplit()",
  "function commitSplitChunk(uint256 index, PrizeAward[] chunk)",
  "function withdrawUnused(uint128 gross)",
  "function reclaimAward(bytes32 id)",
  "function claimFees()",
  "function prizeId() view returns (bytes32)",
  "function token() view returns (address)",
  "function owner() view returns (address)",
  "function windowStart() view returns (uint64)",
  "function windowEnd() view returns (uint64)",
  "function payoutDeadline() view returns (uint64)",
  "function rule() view returns (uint8)",
  "function statedAmount() view returns (uint128)",
  "function freeBalance() view returns (uint128)",
  "function totalDeposited() view returns (uint128)",
  "function reservedPrincipal() view returns (uint128)",
  "function reservedFees() view returns (uint128)",
  "function totalPaid() view returns (uint128)",
  "function totalPayoutFees() view returns (uint128)",
  "function accruedFees() view returns (uint128)",
  "function totalGrossWithdrawn() view returns (uint128)",
  "function totalWithdrawalFees() view returns (uint128)",
  "function objectionUsed() view returns (bool)",
  "function picksBatches() view returns (uint32)",
  "function split() view returns (bytes32 root, uint128 total, uint32 count, uint32 round, uint64 proposedAt, bool objected, bool committed)",
  "function splitChunks() view returns (uint8 chunks, uint16 committedChunks, bool voided)",
  "function splitChunkRoot(uint256 index) view returns (bytes32)",
  "function awards(bytes32 id) view returns (uint64 actorId, uint128 gross, uint128 fee, bytes32 sourceDigest, uint64 committedAt, bool paid)",
  "function reclaimed(bytes32 id) view returns (bool)",
  "function bindings(uint64 actorId) view returns (address destination, uint64 version, bytes32 claimDigest, uint64 activatesAt, bool cancelled)",
  "function priorBindings(uint64 actorId) view returns (address destination, uint64 version, bytes32 claimDigest, uint64 activatesAt, bool cancelled)",
  "function paidVersion(uint64 actorId) view returns (uint64)",
  "function cancelCount(uint64 actorId) view returns (uint8)",
  "function payableBinding(uint64 actorId) view returns (address destination, uint64 version)",
  "event AwardCommitted(bytes32 indexed id, uint64 indexed actorId, uint128 gross, uint128 fee, bytes32 sourceDigest)",
  "event DestinationBound(uint64 indexed actorId, address indexed destination, uint64 version, bytes32 claimDigest, uint64 activatesAt)",
  "event FeesClaimed(address indexed feeRecipient, uint128 amount)",
  "event UnusedWithdrawn(address indexed destination, uint128 gross, uint128 net, uint128 fee)",
]);

export const erc20BalanceAbi = parseAbi(["function balanceOf(address who) view returns (uint256)"]);

const evmRoot = fileURLToPath(new URL("../../evm/", import.meta.url));
const prizeChainId = 31337;
const epochOffset = 1_790_000_000;
const setupTime = epochOffset - 10_000;
const gasLimit = 15_000_000n;
const minted = 10n ** 24n;
const altWalletKey: Hex = "0x000000000000000000000000000000000000000000000000000000000000b1ad";
const maxUint64 = (1n << 64n) - 1n;
export const neverSpec = 9_007_199_254_740_991;
export const rebindDelay = 3 * 86_400;

export type Observed = Omit<Prize, "now" | "unsolicited">;

export interface PrizeWalk {
  now: number;
  factory: Address | undefined;
  vault: Address | undefined;
  splitChunks: readonly (readonly Entry[])[];
}

export const freshPrizeWalk = (): PrizeWalk => ({
  now: 1,
  factory: undefined,
  vault: undefined,
  splitChunks: [],
});

export const chainTime = (specTime: number): bigint => uint(specTime, 64) + BigInt(epochOffset);

const specTimeOf = (ts: bigint): number => {
  if (ts === 0n) return 0;
  if (ts === maxUint64) return neverSpec;
  return count(ts - BigInt(epochOffset));
};

export interface PrizeFixture extends AsyncDisposable {
  readonly chain: Anvil;
  readonly client: PublicClient;
  readonly accounts: Readonly<Record<PrizeRole, Account>>;
  readonly altWallet: Account;
  readonly tokens: Readonly<Record<TokenName, Address>>;
  readonly factoryBytecode: Hex;
  readonly deployScript: Address;
  readonly baseUsdc: Address;
  readonly robinhoodUsdg: Address;
  readonly oldFeeRecipient: Address;
  reset(): Promise<void>;
}

const deployScriptAddress = getAddress("0x000000000000000000000000000000000000de91");

async function deployedBytecode(artifactPath: string): Promise<Hex> {
  const parsed = JSON.parse(await readFile(artifactPath, "utf8")) as { deployedBytecode?: { object?: unknown } };
  const code = parsed.deployedBytecode?.object;
  if (typeof code !== "string" || !isHex(code) || code.length <= 2) {
    throw new Error(`${artifactPath} has no deployedBytecode`);
  }
  return code;
}

export async function launchPrize(): Promise<PrizeFixture> {
  const chain = await anvil({ chainId: prizeChainId, timestamp: setupTime });
  try {
    await refuseMainnet({ url: chain.url, family: "evm" });
    if (chain.accounts.length < prizeRoles.length) {
      throw new Error(`anvil offers ${chain.accounts.length} fixture accounts; the prize driver names ${prizeRoles.length}`);
    }
    const accounts = Object.fromEntries(prizeRoles.map((role, index) => [role, chain.accounts[index]])) as Record<PrizeRole, Account>;
    const altWallet: Account = { address: privateKeyToAccount(altWalletKey).address, privateKey: altWalletKey };
    const from = accounts.deployer.address;
    const build = await forgeBuild(evmRoot, ["src/PrizeVault.sol", "script/DeployPrizeFactory.s.sol", "integration/TestDollar.sol"]);
    let factoryBytecode: Hex;
    const deployScript = deployScriptAddress;
    let tokens: Readonly<Record<TokenName, Address>>;
    try {
      const path = (file: string, contract: string) => `${build.out}/${file}/${contract}.json`;
      factoryBytecode = (await artifact(path("PrizeVault.sol", "PrizeFactory"))).bytecode;
      await chain.rpc("anvil_setCode", [deployScript, await deployedBytecode(path("DeployPrizeFactory.s.sol", "DeployPrizeFactory"))]);
      const dollar = path("TestDollar.sol", "TestDollar");
      tokens = {
        usdc: await deploy(chain, dollar, [], from),
        usdg: await deploy(chain, dollar, [], from),
        other: await deploy(chain, dollar, [], from),
      } as const;
    } finally {
      await build.close();
    }
    for (const token of Object.values(tokens)) {
      for (const role of prizeRoles) {
        const mint = await chain.transact({ from, to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: "mint", args: [accounts[role].address, minted] }) });
        if (mint.status !== "success") throw new Error(`minting prize test token for ${role} reverted`);
      }
    }
    const client = createPublicClient({ transport: http(chain.url) });
    const [baseUsdc, robinhoodUsdg, oldFeeRecipient] = await Promise.all([
      client.readContract({ address: deployScript, abi: deployPrizeFactoryAbi, functionName: "BASE_USDC" }),
      client.readContract({ address: deployScript, abi: deployPrizeFactoryAbi, functionName: "ROBINHOOD_USDG" }),
      client.readContract({ address: deployScript, abi: deployPrizeFactoryAbi, functionName: "OLD_FEE_RECIPIENT" }),
    ]);
    const snapshotTime = (await client.getBlock({ blockTag: "latest" })).timestamp;
    let snapshot = await chain.snapshot();
    return {
      chain,
      client,
      accounts,
      altWallet,
      tokens,
      factoryBytecode,
      deployScript,
      baseUsdc,
      robinhoodUsdg,
      oldFeeRecipient,
      reset: async () => {
        await chain.revert(snapshot);
        await chain.rpc("evm_setTime", [toHex(snapshotTime)]);
        snapshot = await chain.snapshot();
      },
      [Symbol.asyncDispose]: () => chain.close(),
    };
  } catch (error) {
    await chain.close();
    throw error;
  }
}

export async function advancePrizeTime(fixture: PrizeFixture, specAt: number): Promise<void> {
  await fixture.chain.rpc("evm_setNextBlockTimestamp", [toHex(chainTime(specAt))]);
  await fixture.chain.rpc("evm_mine", []);
}

export async function submitPrize(
  fixture: PrizeFixture,
  from: Address,
  call: { readonly to?: Address; readonly data: Hex; readonly value?: bigint },
  specAt: number,
): Promise<TransactionReceipt> {
  await fixture.chain.rpc("evm_setNextBlockTimestamp", [toHex(chainTime(specAt))]);
  const hash = await fixture.chain.rpc("eth_sendTransaction", [
    { from, ...(call.to === undefined ? {} : { to: call.to }), data: call.data, value: toHex(call.value ?? 0n), gas: toHex(gasLimit) },
  ]);
  if (typeof hash !== "string" || !isHex(hash)) throw new Error("eth_sendTransaction answered no hash");
  return fixture.client.waitForTransactionReceipt({ hash, pollingInterval: 50 });
}

export const sendPrize = async (
  fixture: PrizeFixture,
  from: Address,
  call: { readonly to?: Address; readonly data: Hex; readonly value?: bigint },
  specAt: number,
) => (await submitPrize(fixture, from, call, specAt)).status === "success";

export async function shortTransferring(fixture: PrizeFixture, token: Address, specAt: number, run: () => Promise<boolean>): Promise<boolean> {
  const setShort = (amount: bigint) => sendPrize(fixture, fixture.accounts.deployer.address, { to: token, data: encodeFunctionData({ abi: prizeTokenAbi, functionName: "setShortBy", args: [amount] }) }, specAt);
  if (!(await setShort(1n))) throw new Error("setting a short transfer on the prize test token reverted");
  let accepted: boolean;
  try {
    accepted = await run();
  } catch (error) {
    await setShort(0n).catch(() => undefined);
    throw error;
  }
  if (!(await setShort(0n))) throw new Error("clearing the short transfer on the prize test token reverted");
  return accepted;
}

export const prizeIdWord = (id: number): Hex => (id === 0 ? zeroHash : pad(toHex(uint(id, 256)), { size: 32 }));

export const prizeAwardId = (vault: Address, sourceDigest: Hex): Hex =>
  keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "bytes32" }], [BigInt(prizeChainId), vault, sourceDigest]));

export const prizeEntry = (e: Entry) => ({ actorId: uint(e.actor, 64), gross: uint(e.gross, 128), sourceDigest: digestOf(e.source) });

const prizeLeafHash = (e: Entry): Hex => {
  const { actorId, gross, sourceDigest } = prizeEntry(e);
  return keccak256(encodePacked(["uint8", "uint64", "uint128", "bytes32"], [0, actorId, gross, sourceDigest]));
};

export function prizeAwardRoot(entries: readonly Entry[]): Hex {
  if (entries.length === 0) return zeroHash;
  let level = entries.map(prizeLeafHash);
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? keccak256(encodePacked(["uint8", "bytes32", "bytes32"], [1, level[i], level[i + 1]])) : level[i]);
    }
    level = next;
  }
  return level[0] ?? zeroHash;
}

export function splitRootOf(chunks: readonly (readonly Entry[])[]): Hex {
  if (chunks.length === 0) return zeroHash;
  return keccak256(concat(chunks.map(prizeAwardRoot)));
}

const prizeDomain = (vault: Address) => ({ name: "SlopPrizeVault", version: "1", chainId: prizeChainId, verifyingContract: vault }) as const;

const signHash = (key: Hex, hash: Hex): Promise<Hex> => privateKeyToAccount(key).sign({ hash });

export const signPrizeBinding = (
  key: Hex,
  vault: Address,
  message: { actorId: bigint; destination: Address; expectedVersion: bigint; claimDigest: Hex; expiresAt: bigint },
) => signHash(key, hashTypedData({
  domain: prizeDomain(vault),
  types: {
    DestinationBinding: [
      { name: "actorId", type: "uint64" }, { name: "destination", type: "address" }, { name: "expectedVersion", type: "uint64" },
      { name: "claimDigest", type: "bytes32" }, { name: "expiresAt", type: "uint64" },
    ],
  },
  primaryType: "DestinationBinding",
  message,
}));

export const signPrizeSplit = (key: Hex, vault: Address, message: { root: Hex; total: bigint; count: number; round: number }) =>
  signHash(key, hashTypedData({
    domain: prizeDomain(vault),
    types: {
      PrizeSplit: [
        { name: "root", type: "bytes32" }, { name: "total", type: "uint128" }, { name: "count", type: "uint32" }, { name: "round", type: "uint32" },
      ],
    },
    primaryType: "PrizeSplit",
    message,
  }));

export const signPrizePicks = (key: Hex, vault: Address, message: { root: Hex; total: bigint; count: number; batch: number }) =>
  signHash(key, hashTypedData({
    domain: prizeDomain(vault),
    types: {
      PrizePicks: [
        { name: "root", type: "bytes32" }, { name: "total", type: "uint128" }, { name: "count", type: "uint32" }, { name: "batch", type: "uint32" },
      ],
    },
    primaryType: "PrizePicks",
    message,
  }));

export const deployPrizeFactory = (
  fixture: PrizeFixture,
  args: readonly [Address, Address, Address, Address, bigint, readonly Address[]],
): Hex => encodeDeployData({ abi: prizeFactoryAbi, bytecode: fixture.factoryBytecode, args });

export function prizeView(prize: Prize): Observed {
  const { now: _now, unsolicited: _unsolicited, allowedTokens, ...rest } = prize;
  return { ...rest, allowedTokens: [...allowedTokens].sort() };
}

const emptySplit: SplitState = { round: 0, chunks: [], total: 0, proposedAt: 0, objected: false, committed: false, voided: false };

const undeployed: Observed = {
  deployed: false,
  registrar: "", pendingRegistrar: "", registrarEffectiveAt: 0,
  identity: "", pendingIdentity: "", identityEffectiveAt: 0,
  splitSigner: "", pendingSplitSigner: "", splitSignerEffectiveAt: 0,
  frozen: false, feeRecipient: "", bindingDelay: 0,
  allowedTokens: [], prizeIds: [], prizeId: 0, created: false,
  owner: "", token: "", windowStart: 0, windowEnd: 0, payoutDeadline: 0,
  rule: "Split", stated: 0,
  free: 0, deposited: 0, reservedPrincipal: 0, reservedFees: 0,
  paid: 0, payoutFees: 0, grossWithdrawn: 0, withdrawalFees: 0,
  accruedFees: 0, claimedFees: 0, ownerRefunded: 0, balance: 0,
  awards: [], bindings: [], split: emptySplit, objections: 0, picksBatches: 0,
};

const position = (log: { readonly blockNumber: bigint; readonly logIndex: number }) => log.blockNumber * 1_000_000n + BigInt(log.logIndex);

const ordered = <T extends { readonly blockNumber: bigint; readonly logIndex: number }>(logs: readonly T[]) =>
  [...logs].sort((a, b) => (position(a) < position(b) ? -1 : position(a) > position(b) ? 1 : 0));

function roleNamer(fixture: PrizeFixture) {
  return (address: Address): string => {
    if (isAddressEqual(address, zeroAddress)) return "";
    if (isAddressEqual(address, fixture.oldFeeRecipient)) return "oldFees";
    return prizeRoles.find((role) => isAddressEqual(fixture.accounts[role].address, address)) ?? getAddress(address);
  };
}

function tokenNamer(fixture: PrizeFixture) {
  return (address: Address): string => {
    if (isAddressEqual(address, zeroAddress)) return "";
    return tokenNames.find((name) => isAddressEqual(fixture.tokens[name], address)) ?? getAddress(address);
  };
}

const ruleOf = (code: number): AwardRule => {
  if (code === 0) return "Split";
  if (code === 1) return "SponsorPicks";
  throw new Error(`unknown AwardRule code ${code}`);
};

export async function observePrize(fixture: PrizeFixture, walk: PrizeWalk): Promise<Observed> {
  const factory = walk.factory;
  if (factory === undefined) return undeployed;
  const { client } = fixture;
  const nameRole = roleNamer(fixture);
  const nameToken = tokenNamer(fixture);
  const atFactory = { address: factory, abi: prizeFactoryAbi } as const;

  const [
    registrar, pendingRegistrar, registrarEffectiveAt,
    identity, pendingIdentity, identityEffectiveAt,
    splitSigner, pendingSplitSigner, splitSignerEffectiveAt,
    frozen, feeRecipient, bindingDelay,
    usdcAllowed, usdgAllowed, otherAllowed,
    createdLogs,
  ] = await Promise.all([
    client.readContract({ ...atFactory, functionName: "registrar" }),
    client.readContract({ ...atFactory, functionName: "pendingRegistrar" }),
    client.readContract({ ...atFactory, functionName: "registrarEffectiveAt" }),
    client.readContract({ ...atFactory, functionName: "identityAuthority" }),
    client.readContract({ ...atFactory, functionName: "pendingIdentityAuthority" }),
    client.readContract({ ...atFactory, functionName: "identityAuthorityEffectiveAt" }),
    client.readContract({ ...atFactory, functionName: "splitSigner" }),
    client.readContract({ ...atFactory, functionName: "pendingSplitSigner" }),
    client.readContract({ ...atFactory, functionName: "splitSignerEffectiveAt" }),
    client.readContract({ ...atFactory, functionName: "frozen" }),
    client.readContract({ ...atFactory, functionName: "feeRecipient" }),
    client.readContract({ ...atFactory, functionName: "bindingDelay" }),
    client.readContract({ ...atFactory, functionName: "allowedToken", args: [fixture.tokens.usdc] }),
    client.readContract({ ...atFactory, functionName: "allowedToken", args: [fixture.tokens.usdg] }),
    client.readContract({ ...atFactory, functionName: "allowedToken", args: [fixture.tokens.other] }),
    client.getContractEvents({ ...atFactory, eventName: "PrizeCreated", fromBlock: 0n, toBlock: "latest", strict: true }),
  ]);

  const allowedTokens: string[] = [];
  if (otherAllowed) allowedTokens.push("other");
  if (usdcAllowed) allowedTokens.push("usdc");
  if (usdgAllowed) allowedTokens.push("usdg");
  allowedTokens.sort();

  const prizeIds: PrizeKey[] = ordered(createdLogs).map(({ args }) => ({ owner: nameRole(args.owner), id: count(hexToBigInt(args.prizeId)) }));

  const base: Observed = {
    ...undeployed,
    deployed: true,
    registrar: nameRole(registrar),
    pendingRegistrar: nameRole(pendingRegistrar),
    registrarEffectiveAt: specTimeOf(registrarEffectiveAt),
    identity: nameRole(identity),
    pendingIdentity: nameRole(pendingIdentity),
    identityEffectiveAt: specTimeOf(identityEffectiveAt),
    splitSigner: nameRole(splitSigner),
    pendingSplitSigner: nameRole(pendingSplitSigner),
    splitSignerEffectiveAt: specTimeOf(splitSignerEffectiveAt),
    frozen,
    feeRecipient: nameRole(feeRecipient),
    bindingDelay: count(bindingDelay),
    allowedTokens,
    prizeIds,
  };

  const vault = walk.vault;
  if (vault === undefined) return base;

  const atVault = { address: vault, abi: prizeVaultAbi } as const;
  const vaultEvents = { ...atVault, fromBlock: 0n, toBlock: "latest", strict: true } as const;

  const [
    prizeIdHex, tokenAddr, ownerAddr, windowStart, windowEnd, payoutDeadline, ruleCode, stated,
    free, deposited, reservedPrincipal, reservedFees, paid, payoutFees, accruedFees,
    grossWithdrawn, withdrawalFees, objectionUsed, picksBatches, splitRaw, splitChunksRaw,
    committedLogs, boundLogs, claimedLogs, withdrawnLogs,
  ] = await Promise.all([
    client.readContract({ ...atVault, functionName: "prizeId" }),
    client.readContract({ ...atVault, functionName: "token" }),
    client.readContract({ ...atVault, functionName: "owner" }),
    client.readContract({ ...atVault, functionName: "windowStart" }),
    client.readContract({ ...atVault, functionName: "windowEnd" }),
    client.readContract({ ...atVault, functionName: "payoutDeadline" }),
    client.readContract({ ...atVault, functionName: "rule" }),
    client.readContract({ ...atVault, functionName: "statedAmount" }),
    client.readContract({ ...atVault, functionName: "freeBalance" }),
    client.readContract({ ...atVault, functionName: "totalDeposited" }),
    client.readContract({ ...atVault, functionName: "reservedPrincipal" }),
    client.readContract({ ...atVault, functionName: "reservedFees" }),
    client.readContract({ ...atVault, functionName: "totalPaid" }),
    client.readContract({ ...atVault, functionName: "totalPayoutFees" }),
    client.readContract({ ...atVault, functionName: "accruedFees" }),
    client.readContract({ ...atVault, functionName: "totalGrossWithdrawn" }),
    client.readContract({ ...atVault, functionName: "totalWithdrawalFees" }),
    client.readContract({ ...atVault, functionName: "objectionUsed" }),
    client.readContract({ ...atVault, functionName: "picksBatches" }),
    client.readContract({ ...atVault, functionName: "split" }),
    client.readContract({ ...atVault, functionName: "splitChunks" }),
    client.getContractEvents({ ...vaultEvents, eventName: "AwardCommitted" }),
    client.getContractEvents({ ...vaultEvents, eventName: "DestinationBound" }),
    client.getContractEvents({ ...vaultEvents, eventName: "FeesClaimed" }),
    client.getContractEvents({ ...vaultEvents, eventName: "UnusedWithdrawn" }),
  ]);

  const balance = await client.readContract({ address: tokenAddr, abi: erc20BalanceAbi, functionName: "balanceOf", args: [vault] });

  const awards: Award[] = await Promise.all(ordered(committedLogs).map(async ({ args: { id } }) => {
    const [[actorId, gross, fee, sourceDigest, committedAt, isPaid], isReclaimed] = await Promise.all([
      client.readContract({ ...atVault, functionName: "awards", args: [id] }),
      client.readContract({ ...atVault, functionName: "reclaimed", args: [id] }),
    ]);
    return {
      source: count(hexToBigInt(sourceDigest)),
      actor: count(actorId),
      gross: count(gross),
      fee: count(fee),
      committedAt: specTimeOf(committedAt),
      paid: isPaid,
      reclaimed: isReclaimed,
    };
  }));

  const actors: bigint[] = [];
  for (const log of ordered(boundLogs)) {
    if (!actors.includes(log.args.actorId)) actors.push(log.args.actorId);
  }
  const bindings: Binding[] = await Promise.all(actors.map(async (actorId) => {
    const [[, version, , activatesAt, cancelled], [, priorVersion], paidVer, cancels] = await Promise.all([
      client.readContract({ ...atVault, functionName: "bindings", args: [actorId] }),
      client.readContract({ ...atVault, functionName: "priorBindings", args: [actorId] }),
      client.readContract({ ...atVault, functionName: "paidVersion", args: [actorId] }),
      client.readContract({ ...atVault, functionName: "cancelCount", args: [actorId] }),
    ]);
    return {
      actor: count(actorId),
      version: count(version),
      activatesAt: specTimeOf(activatesAt),
      cancelled,
      prior: count(priorVersion),
      paidVersion: count(paidVer),
      cancels,
    };
  }));

  const [splitRoot, splitTotal, , splitRound, splitProposedAt, splitObjected, splitCommitted] = splitRaw;
  const [chunkCount, committedMask, splitVoided] = splitChunksRaw;
  const chunks: Chunk[] = splitRound === 0
    ? []
    : await Promise.all(Array.from({ length: chunkCount }, async (_, index) => {
      const storedRoot = await client.readContract({ ...atVault, functionName: "splitChunkRoot", args: [BigInt(index)] });
      const cached = walk.splitChunks[index] ?? [];
      if (prizeAwardRoot(cached) !== storedRoot) {
        throw new Error(`splitChunkRoot(${index}) ${storedRoot} does not match proposed entries`);
      }
      return {
        index,
        entries: [...cached],
        committed: (committedMask & (1 << index)) !== 0,
      };
    }));
  if (splitRound !== 0 && splitRootOf(chunks.map((c) => c.entries)) !== splitRoot) {
    throw new Error(`split().root ${splitRoot} does not match observed chunks`);
  }

  const split: SplitState = splitRound === 0
    ? emptySplit
    : {
      round: splitRound,
      chunks,
      total: count(splitTotal),
      proposedAt: specTimeOf(splitProposedAt),
      objected: splitObjected,
      committed: splitCommitted,
      voided: splitVoided,
    };

  return {
    ...base,
    prizeId: count(hexToBigInt(prizeIdHex)),
    created: true,
    owner: nameRole(ownerAddr),
    token: nameToken(tokenAddr),
    windowStart: specTimeOf(windowStart),
    windowEnd: specTimeOf(windowEnd),
    payoutDeadline: specTimeOf(payoutDeadline),
    rule: ruleOf(ruleCode),
    stated: count(stated),
    free: count(free),
    deposited: count(deposited),
    reservedPrincipal: count(reservedPrincipal),
    reservedFees: count(reservedFees),
    paid: count(paid),
    payoutFees: count(payoutFees),
    grossWithdrawn: count(grossWithdrawn),
    withdrawalFees: count(withdrawalFees),
    accruedFees: count(accruedFees),
    claimedFees: count(claimedLogs.reduce((sum, { args }) => sum + args.amount, 0n)),
    ownerRefunded: count(withdrawnLogs.reduce((sum, { args }) => sum + args.net, 0n)),
    balance: count(balance),
    awards,
    bindings,
    split,
    objections: objectionUsed ? 1 : 0,
    picksBatches,
  };
}

export { Unrepresentable, digestOf, small, uint };
