// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"; spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { ReviewedPrizeFactory } from "@repo/platform/chain/reviewed";
import { type Account, type Anvil, type ForgeOutput, type Receipt, deploy, forgeBuild } from "@repo/platform/testing/chains";
import { type Address, type Hex, encodeFunctionData, parseAbi, zeroAddress } from "viem";
import { type Bytes32, type EvmAddress, evmAddress, factoryAbi } from "../../../src/chain/evm/abi.ts";
import { depositCalldata } from "../../../src/chain/evm/actions.ts";
import type { EscrowLog } from "../../../src/chain/evm/events.ts";
import { MAX_FEE_PER_GAS, MIN_PRIORITY_FEE } from "../../../src/kernels/attesterLimits.ts";
import { type Period, parsePeriod } from "../../../src/kernels/calendar.ts";
import { type VaultCreation, decodeVault, vaultCreationPlan, vaultKey, vaultsCall } from "../../../src/chain/evm/factories.ts";
import type { MonthlyEntry } from "../../../src/chain/evm/monthlyRoot.ts";
import { createPrizeCalldata, freezeCalldata, prizeVaultsCall, unfreezeCalldata } from "../../../src/chain/evm/prizeFactory.ts";
import { type PrizeAward, prizeAwardRoot, prizeChunks, prizePicksDigest, prizeSplitDigest, prizeSplitRoot } from "../../../src/chain/evm/prizeTypedData.ts";
import { privateKeyToAccount } from "viem/accounts";

const contracts = new URL("../../../../../packages/contracts/evm", import.meta.url).pathname;
const sources = ["src/ProjectEscrow.sol", "vendor/openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol", "integration/TestDollar.sol"];
const dollarAbi = parseAbi(["function mint(address to, uint256 amount)", "function approve(address who, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)", "function blockAddress(address who)"]);

export const FEE_RECIPIENT = "0x0000000000000000000000000000000000000fee" as EvmAddress;

export interface Roles {
  readonly owner: Account;
  readonly authority: Account;
  readonly recipient: Account;
  readonly donor: Account;
  readonly registrar: Account;
  readonly upgrader: Account;
}

export interface EscrowStack extends AsyncDisposable {
  readonly chain: Anvil;
  readonly chainId: bigint;
  readonly roles: Roles;
  readonly factory: EvmAddress;
  readonly implementation: EvmAddress;
  readonly dollar: EvmAddress;
  createVault(creation: VaultCreation): Promise<EvmAddress>;
  call(to: EvmAddress, data: Hex): Promise<Hex>;
  send(from: Address, to: EvmAddress, data: Hex, value?: bigint): Promise<Receipt>;
  fund(vault: EvmAddress, amount: bigint, from: Address): Promise<Receipt>;
  blockDestination(destination: EvmAddress | null): Promise<Receipt>;
  logs(address: EvmAddress, fromBlock: bigint, toBlock: bigint): Promise<ReadonlyArray<EscrowLog>>;
  head(): Promise<bigint>;
  signTypedData(signer: Address, typedData: unknown): Promise<Hex>;
  signTransaction(from: Address, to: EvmAddress, data: Hex): Promise<Hex>;
  sendRaw(raw: Hex): Promise<Receipt>;
  close(): Promise<void>;
}

/** @throws {never} */
export function word(value: bigint): Bytes32 {
  return `0x${value.toString(16).padStart(64, "0")}` as Bytes32;
}

/** @throws {never} */
export function entriesFrom(first: bigint, grosses: ReadonlyArray<bigint>): ReadonlyArray<MonthlyEntry> {
  return grosses.map((gross, index) => ({ actor: 100n + BigInt(index), gross, sourceDigest: word(first + BigInt(index)) }));
}

function period(text: string): Period {
  const parsed = parsePeriod(text);
  if (parsed === undefined) throw new RangeError(`${text} is not a calendar month`);
  return parsed;
}

export const NOVEMBER_2026 = period("2026-11");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const hexText = (value: unknown, what: string): Hex => {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]*$/u.test(value)) throw new Error(`${what} is not hex`);
  return value as Hex;
};

const logOf = (value: unknown): EscrowLog => {
  if (!isRecord(value) || !Array.isArray(value.topics)) throw new Error("eth_getLogs answered a malformed log");
  return {
    address: hexText(value.address, "log address"),
    topics: value.topics.map((topic) => hexText(topic, "log topic")),
    data: hexText(value.data, "log data"),
    blockNumber: BigInt(hexText(value.blockNumber, "log block")),
    blockHash: hexText(value.blockHash, "log block hash"),
    transactionHash: hexText(value.transactionHash, "log transaction"),
    logIndex: Number(BigInt(hexText(value.logIndex, "log index"))),
    removed: value.removed === true,
  };
};

const role = (chain: Anvil, index: number): Account => {
  const account = chain.accounts[index];
  if (account === undefined) throw new Error(`anvil has no account ${index}`);
  return account;
};

const lower = (address: Address): EvmAddress => {
  const parsed = evmAddress(address);
  if (parsed === undefined) throw new Error(`${address} is not an address`);
  return parsed;
};

export async function escrowStack(chain: Anvil): Promise<EscrowStack> {
  const built: ForgeOutput = await forgeBuild(contracts, sources);
  try {
    const roles: Roles = { owner: role(chain, 0), authority: role(chain, 1), recipient: role(chain, 2), donor: role(chain, 3), registrar: role(chain, 4), upgrader: role(chain, 5) };
    const path = (file: string, name: string) => `${built.out}/${file}/${name}.json`;
    const deployer = roles.registrar.address;
    const implementation = lower(await deploy(chain, path("ProjectEscrow.sol", "ProjectEscrow"), [], deployer));
    const factoryImplementation = await deploy(chain, path("ProjectEscrow.sol", "EscrowFactory"), [], deployer);
    const initialize = encodeFunctionData({ abi: factoryAbi, functionName: "initialize", args: [roles.registrar.address, FEE_RECIPIENT, roles.authority.address, 0n, roles.upgrader.address, implementation] });
    const factory = lower(await deploy(chain, path("ERC1967Proxy.sol", "ERC1967Proxy"), [factoryImplementation, initialize], deployer));
    const dollar = lower(await deploy(chain, path("TestDollar.sol", "TestDollar"), [], deployer));
    const call = async (to: EvmAddress, data: Hex) => hexText(await chain.rpc("eth_call", [{ to, data }, "latest"]), "eth_call answer");
    const send = async (from: Address, to: EvmAddress, data: Hex, value?: bigint) => {
      const receipt = await chain.transact({ from, to, data, ...(value === undefined ? {} : { value }) });
      if (receipt.status !== "success") throw new Error(`${data.slice(0, 10)} to ${to} reverted in ${receipt.transactionHash}`);
      return receipt;
    };
    const quantity = (value: bigint) => `0x${value.toString(16)}`;
    const head = async () => BigInt(hexText(await chain.rpc("eth_blockNumber"), "eth_blockNumber"));
    const receiptOf = async (hash: Hex): Promise<Receipt> => {
      let found = await chain.rpc("eth_getTransactionReceipt", [hash]);
      if (!isRecord(found)) {
        await chain.rpc("evm_mine");
        found = await chain.rpc("eth_getTransactionReceipt", [hash]);
      }
      if (!isRecord(found)) throw new Error(`no receipt for ${hash}`);
      return { transactionHash: hash, blockNumber: BigInt(hexText(found.blockNumber, "receipt block")), status: found.status === "0x1" ? "success" : "reverted", contractAddress: undefined };
    };
    const close = () => built.close();
    return {
      chain,
      chainId: BigInt(chain.chainId),
      roles,
      factory,
      implementation,
      dollar,
      call,
      send,
      createVault: async (creation) => {
        const plan = vaultCreationPlan(factory, creation);
        await send(plan.from, plan.to, plan.data);
        const vault = decodeVault(await call(factory, vaultsCall(vaultKey(creation))));
        if (vault === null || vault === undefined) throw new Error("the factory recorded no vault for the creation key");
        return vault;
      },
      fund: async (vault, amount, from) => {
        await send(from, dollar, encodeFunctionData({ abi: dollarAbi, functionName: "mint", args: [from, amount] }));
        await send(from, dollar, encodeFunctionData({ abi: dollarAbi, functionName: "approve", args: [vault, amount] }));
        return send(from, vault, depositCalldata(amount));
      },
      blockDestination: (destination) => send(roles.owner.address, dollar, encodeFunctionData({ abi: dollarAbi, functionName: "blockAddress", args: [destination ?? zeroAddress] })),
      logs: async (address, fromBlock, toBlock) => {
        const answer = await chain.rpc("eth_getLogs", [{ address, fromBlock: `0x${fromBlock.toString(16)}`, toBlock: `0x${toBlock.toString(16)}` }]);
        if (!Array.isArray(answer)) throw new Error("eth_getLogs answered no list");
        return answer.map(logOf);
      },
      head,
      signTypedData: async (signer, typedData) => hexText(await chain.rpc("eth_signTypedData_v4", [signer, typedData]), "typed-data signature"),
      signTransaction: async (from, to, data) => {
        const nonce = hexText(await chain.rpc("eth_getTransactionCount", [from, "pending"]), "nonce");
        const request = { from, to, data, value: "0x0", nonce, chainId: quantity(BigInt(chain.chainId)), type: "0x2", gas: quantity(500_000n), maxFeePerGas: quantity(MAX_FEE_PER_GAS), maxPriorityFeePerGas: quantity(MIN_PRIORITY_FEE) };
        return hexText(await chain.rpc("eth_signTransaction", [request]), "signed transaction");
      },
      sendRaw: async (raw) => receiptOf(hexText(await chain.rpc("eth_sendRawTransaction", [raw]), "transaction hash")),
      close,
      [Symbol.asyncDispose]: close,
    };
  } catch (error) {
    await built.close();
    throw error;
  }
}


const prizeSources = ["src/PrizeVault.sol", "integration/TestDollar.sol"];
const prizeVaultAbi = parseAbi([
  "function commitPicks((uint64 actorId,uint128 gross,bytes32 sourceDigest)[] entries, uint32 batch, bytes attestation)",
  "function pay(bytes32 id, uint64 expectedBindingVersion)",
  "function proposeSplit((uint64 actorId,uint128 gross,bytes32 sourceDigest)[][] chunks, bytes attestation)",
  "function commitSplitChunk(uint256 index, (uint64 actorId,uint128 gross,bytes32 sourceDigest)[] chunk)",
  "function objectSplit()",
  "function voidSplit()",
  "function cancelBinding(uint64 actorId, uint64 expectedVersion)",
]);

export interface PrizeTerms {
  readonly prizeId: Bytes32;
  readonly windowStart: bigint;
  readonly windowEnd: bigint;
  readonly payoutDeadline: bigint;
  readonly rule: 0 | 1;
  readonly statedAmount: bigint;
}

export interface PrizeStack extends AsyncDisposable {
  readonly chain: Anvil;
  readonly chainId: bigint;
  readonly roles: Roles;
  readonly factory: EvmAddress;
  readonly deployer: EvmAddress;
  readonly dollar: EvmAddress;
  readonly splitSigner: Account;
  readonly deployerCode: string;
  readonly vaultImmutableRegions: ReadonlyArray<{ readonly start: number; readonly length: number }>;
  createPrize(owner: Account, terms: PrizeTerms): Promise<EvmAddress>;
  sendCreatePrize(owner: Account, terms: PrizeTerms, token?: EvmAddress): Promise<Receipt>;
  review(vault: EvmAddress, network: string): Promise<ReviewedPrizeFactory>;
  call(to: EvmAddress, data: Hex): Promise<Hex>;
  fund(vault: EvmAddress, amount: bigint, from: Address): Promise<Receipt>;
  commitPicks(vault: EvmAddress, entries: ReadonlyArray<PrizeAward>, batch: number): Promise<Receipt>;
  commitAttestedPicks(vault: EvmAddress, entries: ReadonlyArray<PrizeAward>, batch: number, attestation: Hex): Promise<Receipt>;
  proposeSplit(vault: EvmAddress, chunks: ReadonlyArray<ReadonlyArray<PrizeAward>>, attestation: Hex, from: Address): Promise<Receipt>;
  proposeSigned(vault: EvmAddress, entries: ReadonlyArray<PrizeAward>, round: number): Promise<Receipt>;
  commitSplitChunk(vault: EvmAddress, index: number, chunk: ReadonlyArray<PrizeAward>): Promise<Receipt>;
  now(): Promise<bigint>;
  pay(vault: EvmAddress, id: Bytes32, version: bigint, from: Address): Promise<Receipt>;
  balanceOf(holder: EvmAddress): Promise<bigint>;
  warpTo(timestamp: bigint): Promise<void>;
  signTypedData(signer: Address, typedData: unknown): Promise<Hex>;
  freeze(): Promise<Receipt>;
  unfreeze(): Promise<Receipt>;
  objectSplit(vault: EvmAddress): Promise<Receipt>;
  voidSplit(vault: EvmAddress): Promise<Receipt>;
  cancelBinding(vault: EvmAddress, actorId: bigint, expectedVersion: bigint): Promise<Receipt>;
  send(from: Address, to: EvmAddress, data: Hex): Promise<Receipt>;
  codeOf(address: EvmAddress): Promise<string>;
  head(): Promise<bigint>;
  close(): Promise<void>;
}

export async function prizeStack(chain: Anvil, bindingDelay = 0n): Promise<PrizeStack> {
  const built: ForgeOutput = await forgeBuild(contracts, prizeSources);
  try {
    const roles: Roles = { owner: role(chain, 0), authority: role(chain, 1), recipient: role(chain, 2), donor: role(chain, 3), registrar: role(chain, 4), upgrader: role(chain, 5) };
    const splitSigner = role(chain, 6);
    const path = (file: string, name: string) => `${built.out}/${file}/${name}.json`;
    const deployerAccount = roles.registrar.address;
    const dollar = lower(await deploy(chain, path("TestDollar.sol", "TestDollar"), [], deployerAccount));
    const factory = lower(await deploy(chain, path("PrizeVault.sol", "PrizeFactory"), [roles.registrar.address, roles.authority.address, splitSigner.address, FEE_RECIPIENT, bindingDelay, [dollar]], deployerAccount));
    const call = async (to: EvmAddress, data: Hex) => hexText(await chain.rpc("eth_call", [{ to, data }, "latest"]), "eth_call answer");
    const send = async (from: Address, to: EvmAddress, data: Hex) => {
      const receipt = await chain.transact({ from, to, data });
      if (receipt.status !== "success") throw new Error(`${data.slice(0, 10)} to ${to} reverted in ${receipt.transactionHash}`);
      return receipt;
    };
    const codeOf = async (address: EvmAddress) => hexText(await chain.rpc("eth_getCode", [address, "latest"]), "eth_getCode answer");
    const deployerWord = await call(factory, encodeFunctionData({ abi: [{ type: "function", name: "deployer", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }], functionName: "deployer" }));
    const deployerAddress = lower(`0x${deployerWord.slice(-40)}`);
    const vaultArtifact: unknown = JSON.parse(await readFile(path("PrizeVault.sol", "PrizeVault"), "utf8"));
    const references = isRecord(vaultArtifact) && isRecord(vaultArtifact.deployedBytecode) && isRecord(vaultArtifact.deployedBytecode.immutableReferences) ? vaultArtifact.deployedBytecode.immutableReferences : undefined;
    if (references === undefined) throw new Error("the PrizeVault artifact has no immutable references");
    const regions = Object.values(references).flatMap((entries) => (Array.isArray(entries) ? (entries as unknown[]) : [])).map((entry) => {
      if (!isRecord(entry) || typeof entry.start !== "number" || typeof entry.length !== "number") throw new Error("malformed immutable reference");
      return { start: entry.start, length: entry.length };
    });
    const close = () => built.close();
    return {
      chain,
      chainId: BigInt(chain.chainId),
      roles,
      factory,
      deployer: deployerAddress,
      dollar,
      splitSigner,
      deployerCode: await codeOf(deployerAddress),
      vaultImmutableRegions: regions,
      call,
      codeOf,
      head: async () => BigInt(hexText(await chain.rpc("eth_blockNumber"), "eth_blockNumber")),
      fund: async (vault, amount, from) => {
        await send(from, dollar, encodeFunctionData({ abi: dollarAbi, functionName: "mint", args: [from, amount] }));
        await send(from, dollar, encodeFunctionData({ abi: dollarAbi, functionName: "approve", args: [vault, amount] }));
        return send(from, vault, depositCalldata(amount));
      },
      commitPicks: async (vault, entries, batch) => {
        const total = entries.reduce((sum, entry) => sum + entry.gross, 0n);
        const digest = prizePicksDigest(BigInt(chain.chainId), vault, { root: prizeAwardRoot(entries), total, count: entries.length, batch });
        const attestation = await privateKeyToAccount(splitSigner.privateKey).sign({ hash: digest });
        return send(roles.owner.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "commitPicks", args: [entries.map((entry) => ({ ...entry })), batch, attestation] }));
      },
      commitAttestedPicks: (vault, entries, batch, attestation) => send(roles.owner.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "commitPicks", args: [entries.map((entry) => ({ ...entry })), batch, attestation] })),
      proposeSplit: (vault, chunks, attestation, from) => send(from, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "proposeSplit", args: [chunks.map((chunk) => chunk.map((entry) => ({ ...entry }))), attestation] })),
      proposeSigned: async (vault, entries, round) => {
        const chunks = prizeChunks(entries);
        const total = entries.reduce((sum, entry) => sum + entry.gross, 0n);
        const digest = prizeSplitDigest(BigInt(chain.chainId), vault, { root: prizeSplitRoot(chunks), total, count: entries.length, round });
        const attestation = await privateKeyToAccount(splitSigner.privateKey).sign({ hash: digest });
        return send(roles.donor.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "proposeSplit", args: [chunks.map((chunk) => chunk.map((entry) => ({ ...entry }))), attestation] }));
      },
      commitSplitChunk: (vault, index, chunk) => send(roles.donor.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "commitSplitChunk", args: [BigInt(index), chunk.map((entry) => ({ ...entry }))] })),
      now: async () => {
        const block: unknown = await chain.rpc("eth_getBlockByNumber", ["latest", false]);
        if (!isRecord(block) || typeof block.timestamp !== "string") throw new Error("the chain answered no latest block");
        return BigInt(block.timestamp);
      },
      pay: (vault, id, version, from) => send(from, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "pay", args: [id, version] })),
      balanceOf: async (holder) => BigInt(await call(dollar, encodeFunctionData({ abi: dollarAbi, functionName: "balanceOf", args: [holder] }))),
      warpTo: async (timestamp) => {
        await chain.rpc("evm_setNextBlockTimestamp", [Number(timestamp)]);
        await chain.mine();
      },
      signTypedData: async (signer, typedData) => hexText(await chain.rpc("eth_signTypedData_v4", [signer, typedData]), "typed-data signature"),
      freeze: () => send(roles.registrar.address, factory, freezeCalldata()),
      unfreeze: () => send(roles.registrar.address, factory, unfreezeCalldata()),
      objectSplit: (vault) => send(roles.owner.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "objectSplit" })),
      voidSplit: (vault) => send(roles.registrar.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "voidSplit" })),
      cancelBinding: (vault, actorId, expectedVersion) => send(roles.owner.address, vault, encodeFunctionData({ abi: prizeVaultAbi, functionName: "cancelBinding", args: [actorId, expectedVersion] })),
      send,
      sendCreatePrize: (owner, terms, token) => send(owner.address, factory, createPrizeCalldata({ ...terms, token: token ?? dollar })),
      review: async (vault, network) => {
        const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
        const bytesOf = (code: string) => Uint8Array.from(Buffer.from(code.slice(2), "hex"));
        const vaultBytes = bytesOf(await codeOf(vault));
        for (const region of regions) vaultBytes.fill(0, region.start, region.start + region.length);
        return {
          network,
          sourceCommit: "7fdedd3507c3f79217ccc896ace0e0b7472ca092",
          factory,
          factoryCodeSha256: digest(bytesOf(await codeOf(factory))),
          deployerCodeSha256: digest(bytesOf(await codeOf(deployerAddress))),
          vaultCodeSha256: digest(vaultBytes),
          vaultImmutableRegions: regions,
          registrar: lower(roles.registrar.address),
          identityAuthority: lower(roles.authority.address),
          splitSigner: lower(splitSigner.address),
          feeRecipient: FEE_RECIPIENT,
          bindingDelaySeconds: bindingDelay,
        };
      },
      createPrize: async (owner, terms) => {
        await send(owner.address, factory, createPrizeCalldata({ ...terms, token: dollar }));
        const vault = decodeVault(await call(factory, prizeVaultsCall(lower(owner.address), terms.prizeId)));
        if (vault === null || vault === undefined) throw new Error("the factory recorded no vault for the prize");
        return vault;
      },
      close,
      [Symbol.asyncDispose]: close,
    };
  } catch (error) {
    await built.close();
    throw error;
  }
}
