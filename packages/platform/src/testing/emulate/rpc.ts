// spec/settlement/evmScan.md, "A run first authenticates the RPC chain, including for an empty page"; spec/settlement/solanaScan.md, "A fresh scan invocation verifies the selected endpoint's network"
import { createHash } from "node:crypto";
import type { ServerResponse } from "node:http";
import { keccak256 } from "viem";
import {
  type EmulatorContext,
  type EmulatorOptions,
  type ParsedRequest,
  type RunningEmulator,
  asNumber,
  asRecord,
  asString,
  createEmulatorServer,
  ownGet,
  sendBytes,
  sendJson,
} from "vibestack/emulate";
import { base58Decode, base64Decode, firstSignature } from "../../chain/solanaWire.ts";

export type EvmChainKey = "base" | "ethereum" | "robinhood" | "base-sepolia" | "robinhood-testnet";
export type SolanaClusterKey = "mainnet-beta" | "devnet" | "testnet" | "recovery" | "local";

export interface EvmChainState {
  chainIdHex: string;
  clientVersion: string;
  blockNumberHex: string;
  readonly balances: Record<string, string>;
  readonly codes: Record<string, string>;
  readonly callResults: Record<string, string>;
  readonly logs: unknown[];
  readonly receipts: Record<string, unknown>;
  readonly sentTransactions: string[];
  proxyTo?: string;
}

export interface SolanaClusterState {
  genesisHash: string;
  slot: number;
  blockhash: string;
  readonly blockhashLastValidBlockHeight: Record<string, number>;
  firstAvailableBlock: number;
  readonly balances: Record<string, number>;
  readonly accounts: Record<string, unknown>;
  readonly tokenAccounts: Record<string, unknown[]>;
  readonly signatures: Record<string, unknown[]>;
  readonly transactions: Record<string, unknown>;
  readonly sentTransactions: string[];
  proxyTo?: string;
}

export interface RpcState {
  readonly evm: Record<EvmChainKey, EvmChainState>;
  readonly solana: Record<SolanaClusterKey, SolanaClusterState>;
}

export interface RpcEmulator extends RunningEmulator<RpcState> {
  setEvmProxy(chain: EvmChainKey, upstreamUrl: string | undefined, namespace?: string): void;
  setSolanaProxy(cluster: SolanaClusterKey, upstreamUrl: string | undefined, namespace?: string): void;
}

export const rpcHostRoutes: Readonly<Record<string, { readonly family: "evm"; readonly key: EvmChainKey } | { readonly family: "solana"; readonly key: SolanaClusterKey }>> = {
  "mainnet.base.org": { family: "evm", key: "base" },
  "sepolia.base.org": { family: "evm", key: "base-sepolia" },
  "base-rpc.publicnode.com": { family: "evm", key: "base" },
  "ethereum-rpc.publicnode.com": { family: "evm", key: "ethereum" },
  "rpc.mainnet.chain.robinhood.com": { family: "evm", key: "robinhood" },
  "rpc.testnet.chain.robinhood.com": { family: "evm", key: "robinhood-testnet" },
  "robinhood-rpc.publicnode.com": { family: "evm", key: "robinhood" },
  "api.mainnet-beta.solana.com": { family: "solana", key: "mainnet-beta" },
  "api.devnet.solana.com": { family: "solana", key: "devnet" },
  "api.testnet.solana.com": { family: "solana", key: "testnet" },
  "solana-rpc.publicnode.com": { family: "solana", key: "mainnet-beta" },
  "public.rpc.solanavibestation.com": { family: "solana", key: "recovery" },
};

const evmChainKeys: ReadonlyArray<EvmChainKey> = ["base", "ethereum", "robinhood", "base-sepolia", "robinhood-testnet"];
const solanaClusterKeys: ReadonlyArray<SolanaClusterKey> = ["mainnet-beta", "devnet", "testnet", "recovery", "local"];

function isEvmChainKey(value: string): value is EvmChainKey {
  return (evmChainKeys as ReadonlyArray<string>).includes(value);
}

function isSolanaClusterKey(value: string): value is SolanaClusterKey {
  return (solanaClusterKeys as ReadonlyArray<string>).includes(value);
}

function makeEvmChain(chainIdHex: string): EvmChainState {
  return {
    chainIdHex,
    clientVersion: "anvil/emulate-0.1.0",
    blockNumberHex: "0x1000",
    balances: {},
    codes: {},
    callResults: {},
    logs: [],
    receipts: {},
    sentTransactions: [],
  };
}

function makeSolanaCluster(genesisHash: string): SolanaClusterState {
  return {
    genesisHash,
    slot: 100_000,
    blockhash: "GSwGNGyYJZGEcQpbgwJ7yBKAcJfhkdh1UZ3oczWCQBHq",
    blockhashLastValidBlockHeight: {},
    firstAvailableBlock: 0,
    balances: {},
    accounts: {},
    tokenAccounts: {},
    signatures: {},
    transactions: {},
    sentTransactions: [],
  };
}

function createInitialState(): RpcState {
  return {
    evm: {
      base: makeEvmChain("0x2105"),
      ethereum: makeEvmChain("0x1"),
      robinhood: makeEvmChain("0x1237"),
      "base-sepolia": makeEvmChain("0x14a34"),
      "robinhood-testnet": makeEvmChain("0xb626"),
    },
    solana: {
      "mainnet-beta": makeSolanaCluster("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"),
      devnet: makeSolanaCluster("EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"),
      testnet: makeSolanaCluster("4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY"),
      recovery: makeSolanaCluster("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"),
      local: makeSolanaCluster("LocalEmulateGenesis1111111111111111111111111"),
    },
  };
}

function encodeAbiUint256(value: bigint): string {
  return `0x${value.toString(16).padStart(64, "0")}`;
}

function encodeAbiString(text: string): string {
  const bytes = Buffer.from(text, "utf8");
  const paddedLength = Math.ceil(bytes.byteLength / 32) * 32;
  const padded = Buffer.alloc(paddedLength);
  bytes.copy(padded);
  return `0x${encodeAbiUint256(32n).slice(2)}${encodeAbiUint256(BigInt(bytes.byteLength)).slice(2)}${padded.toString("hex")}`;
}

function defaultEvmCallResult(data: string): string {
  const selector = data.slice(0, 10).toLowerCase();
  if (selector === "0x313ce567") return encodeAbiUint256(6n);
  if (selector === "0x95d89b41") return encodeAbiString("USDC");
  if (selector === "0x06fdde03") return encodeAbiString("USD Coin");
  if (selector === "0x70a08231") return encodeAbiUint256(0n);
  return encodeAbiUint256(0n);
}

const evmQuantity = /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/u;
const evmHeadTags: ReadonlyArray<string> = ["latest", "safe", "finalized", "pending"];

function evmBlockHash(chain: EvmChainState, number: bigint): string {
  return `0x${createHash("sha256").update(`${chain.chainIdHex}:${number.toString(16)}`).digest("hex")}`;
}

function dispatchEvmCall(chain: EvmChainState, method: string, params: readonly unknown[]): { readonly result?: unknown; readonly error?: { readonly code: number; readonly message: string } } {
  switch (method) {
    case "eth_chainId":
      return { result: chain.chainIdHex };
    case "net_version":
      return { result: String(BigInt(chain.chainIdHex)) };
    case "web3_clientVersion":
      return { result: chain.clientVersion };
    case "eth_blockNumber":
      return { result: chain.blockNumberHex };
    case "eth_getBlockByNumber": {
      const head = BigInt(chain.blockNumberHex);
      const tag = asString(params[0]) ?? "";
      const number = tag === "earliest" ? 0n : evmQuantity.test(tag) ? BigInt(tag) : evmHeadTags.includes(tag) ? head : undefined;
      if (number === undefined) return { error: { code: -32602, message: `invalid block number or tag: ${tag}` } };
      if (typeof params[1] !== "boolean") return { error: { code: -32602, message: "invalid hydrated transactions flag: expected a boolean" } };
      if (number > head) return { result: null };
      return {
        result: {
          number: `0x${number.toString(16)}`,
          hash: evmBlockHash(chain, number),
          parentHash: number === 0n ? `0x${"0".repeat(64)}` : evmBlockHash(chain, number - 1n),
          timestamp: "0x69310000",
          transactions: [],
        },
      };
    }
    case "eth_getCode": {
      const address = (asString(params[0]) ?? "").toLowerCase();
      return { result: ownGet(chain.codes, address) ?? "0x" };
    }
    case "eth_getBalance": {
      const address = (asString(params[0]) ?? "").toLowerCase();
      return { result: ownGet(chain.balances, address) ?? "0x0" };
    }
    case "eth_call": {
      const callObj = asRecord(params[0]);
      const to = (asString(callObj?.to) ?? "").toLowerCase();
      const data = (asString(callObj?.data) ?? asString(callObj?.input) ?? "").toLowerCase();
      const seeded = ownGet(chain.callResults, `${to}:${data}`) ?? ownGet(chain.callResults, `${to}:${data.slice(0, 10)}`);
      return { result: seeded ?? defaultEvmCallResult(data) };
    }
    case "eth_getLogs":
      return { result: chain.logs };
    case "eth_getTransactionReceipt": {
      const txHash = (asString(params[0]) ?? "").toLowerCase();
      return { result: ownGet(chain.receipts, txHash) ?? null };
    }
    case "eth_sendRawTransaction": {
      const raw = asString(params[0]) ?? "";
      if (!/^0x(?:[0-9a-fA-F]{2})+$/u.test(raw)) return { error: { code: -32602, message: "invalid raw transaction" } };
      chain.sentTransactions.push(raw);
      return { result: keccak256(raw as `0x${string}`) };
    }
    default:
      return { error: { code: -32601, message: `Unsupported EVM method: ${method}` } };
  }
}

function signaturesPage(newestFirst: readonly unknown[], config: Record<string, unknown> | undefined): { readonly result?: unknown; readonly error?: { readonly code: number; readonly message: string } } {
  const limit = config?.limit === undefined ? 1000 : asNumber(config.limit);
  if (limit === undefined || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
    return { error: { code: -32602, message: "Invalid limit; max 1000" } };
  }
  const signatureOf = (entry: unknown) => asString(asRecord(entry)?.signature);
  const before = asString(config?.before);
  const until = asString(config?.until);
  const start = before === undefined ? 0 : newestFirst.findIndex((entry) => signatureOf(entry) === before) + 1;
  if (start === 0 && before !== undefined) return { result: [] };
  const stop = until === undefined ? -1 : newestFirst.findIndex((entry) => signatureOf(entry) === until);
  const end = stop === -1 ? newestFirst.length : stop;
  return { result: newestFirst.slice(start, end).slice(0, limit) };
}

const BLOCKHASH_VALID_BLOCKS = 150;

function recentBlockhashes(cluster: SolanaClusterState): Record<string, number> {
  if (ownGet(cluster.blockhashLastValidBlockHeight, cluster.blockhash) === undefined) cluster.blockhashLastValidBlockHeight[cluster.blockhash] = cluster.slot + BLOCKHASH_VALID_BLOCKS;
  return cluster.blockhashLastValidBlockHeight;
}

function dispatchSolanaCall(cluster: SolanaClusterState, method: string, params: readonly unknown[]): { readonly result?: unknown; readonly error?: { readonly code: number; readonly message: string } } {
  const context = { slot: cluster.slot };
  switch (method) {
    case "getGenesisHash":
      return { result: cluster.genesisHash };
    case "getSlot":
      return { result: cluster.slot };
    case "getLatestBlockhash":
      return { result: { context, value: { blockhash: cluster.blockhash, lastValidBlockHeight: recentBlockhashes(cluster)[cluster.blockhash] } } };
    case "getBlockHeight":
      return { result: cluster.slot };
    case "getFirstAvailableBlock":
      return { result: cluster.firstAvailableBlock };
    case "isBlockhashValid": {
      const lastValidBlockHeight = ownGet(recentBlockhashes(cluster), asString(params[0]) ?? "");
      return { result: { context, value: lastValidBlockHeight !== undefined && cluster.slot <= lastValidBlockHeight } };
    }
    case "getBalance": {
      const pubkey = asString(params[0]) ?? "";
      return { result: { context, value: ownGet(cluster.balances, pubkey) ?? 0 } };
    }
    case "getAccountInfo": {
      const pubkey = asString(params[0]) ?? "";
      return { result: { context, value: ownGet(cluster.accounts, pubkey) ?? null } };
    }
    case "getTokenAccountsByOwner": {
      const owner = asString(params[0]) ?? "";
      return { result: { context, value: ownGet(cluster.tokenAccounts, owner) ?? [] } };
    }
    case "getSignaturesForAddress":
      return signaturesPage(ownGet(cluster.signatures, asString(params[0]) ?? "") ?? [], asRecord(params[1]));
    case "getTransaction": {
      const signature = asString(params[0]) ?? "";
      return { result: ownGet(cluster.transactions, signature) ?? null };
    }
    case "sendTransaction": {
      const payload = asString(params[0]) ?? "";
      const config = asRecord(params[1] ?? {});
      const encoding = config?.encoding ?? "base58";
      if (config === undefined || (encoding !== "base58" && encoding !== "base64"))
        return { error: { code: -32602, message: "unsupported encoding. Supported encodings: base58, base64" } };
      const wire = encoding === "base64" ? base64Decode(payload) : base58Decode(payload);
      const signature = wire === undefined ? undefined : firstSignature(wire);
      if (signature === undefined) return { error: { code: -32602, message: "failed to deserialize transaction" } };
      cluster.sentTransactions.push(payload);
      return { result: signature };
    }
    default:
      return { error: { code: -32601, message: `Unsupported Solana method: ${method}` } };
  }
}

function resolveTarget(req: ParsedRequest): { readonly family: "evm"; readonly key: EvmChainKey } | { readonly family: "solana"; readonly key: SolanaClusterKey } | undefined {
  const evmMatch = /^\/evm\/([^/]+)$/u.exec(req.pathname);
  if (evmMatch?.[1] && isEvmChainKey(evmMatch[1])) return { family: "evm", key: evmMatch[1] };
  const solanaMatch = /^\/solana\/([^/]+)$/u.exec(req.pathname);
  if (solanaMatch?.[1] && isSolanaClusterKey(solanaMatch[1])) return { family: "solana", key: solanaMatch[1] };
  const host = (ownGet(req.headers, "x-emulate-host") ?? "").toLowerCase();
  return ownGet(rpcHostRoutes, host);
}

async function proxyUpstream(upstreamUrl: string, rawBytes: Buffer, res: ServerResponse): Promise<void> {
  const response = await globalThis.fetch(upstreamUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new Uint8Array(rawBytes),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  sendBytes(res, response.status, bytes, response.headers.get("content-type") ?? "application/json; charset=utf-8");
}

type RpcDispatch = (method: string, params: readonly unknown[]) => { readonly result?: unknown; readonly error?: { readonly code: number; readonly message: string } };

function invalidRequest(id: unknown = null): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid Request" } };
}

function handleSingleCall(body: unknown, dispatch: RpcDispatch): Record<string, unknown> | undefined {
  const rec = asRecord(body);
  const hasId = rec !== undefined && Object.hasOwn(rec, "id");
  const id = hasId ? rec.id : null;
  const idValid = !hasId || id === null || typeof id === "string" || (typeof id === "number" && Number.isFinite(id));
  const method = asString(rec?.method);
  // JSON-RPC 2.0 section 4: jsonrpc MUST be exactly "2.0", method a String,
  // id a String, Number, or Null, and params a structured value. A real node
  // refuses anything else without dispatching, so the emulator must too.
  if (rec === undefined || rec.jsonrpc !== "2.0" || !method || !idValid
    || (rec.params !== undefined && !Array.isArray(rec.params) && asRecord(rec.params) === undefined)) {
    return invalidRequest(idValid && hasId ? id : null);
  }
  if (!Array.isArray(rec.params) && rec.params !== undefined) {
    // Named params are structured, but every EVM and Solana method here is
    // positional: a node answers Invalid params instead of reading defaults.
    return hasId ? { jsonrpc: "2.0", id, error: { code: -32602, message: "Invalid params" } } : undefined;
  }
  const outcome = dispatch(method, Array.isArray(rec.params) ? rec.params : []);
  // Section 4.1: a notification (no id member) is executed but never answered.
  if (!hasId) return undefined;
  return outcome.error !== undefined
    ? { jsonrpc: "2.0", id, error: outcome.error }
    : { jsonrpc: "2.0", id, result: outcome.result };
}

function handleRpcBody(req: ParsedRequest, res: ServerResponse, dispatch: RpcDispatch): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(req.rawBody) as unknown;
  } catch {
    sendJson(res, 200, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  if (!Array.isArray(parsed)) {
    const response = handleSingleCall(parsed, dispatch);
    if (response === undefined) sendBytes(res, 204, new Uint8Array(0), "application/json; charset=utf-8");
    else sendJson(res, 200, response);
    return;
  }
  // Section 6: an empty batch is one Invalid Request object, and a batch of
  // notifications only returns nothing at all, never an empty array.
  if (parsed.length === 0) {
    sendJson(res, 200, invalidRequest());
    return;
  }
  const responses = parsed
    .map((item) => handleSingleCall(item, dispatch))
    .filter((response): response is Record<string, unknown> => response !== undefined);
  if (responses.length === 0) sendBytes(res, 204, new Uint8Array(0), "application/json; charset=utf-8");
  else sendJson(res, 200, responses);
}

function applyEvmSeed(chain: EvmChainState, raw: Record<string, unknown>): void {
  const chainIdHex = asString(raw.chainIdHex);
  if (chainIdHex) chain.chainIdHex = chainIdHex;
  const clientVersion = asString(raw.clientVersion);
  if (clientVersion) chain.clientVersion = clientVersion;
  const blockNumberHex = asString(raw.blockNumberHex);
  if (blockNumberHex) chain.blockNumberHex = blockNumberHex;
  const proxyTo = asString(raw.proxyTo);
  if (proxyTo !== undefined) chain.proxyTo = proxyTo || undefined;
  const balances = asRecord(raw.balances);
  if (balances) {
    for (const [address, balance] of Object.entries(balances)) {
      const hex = asString(balance);
      if (hex) chain.balances[address.toLowerCase()] = hex;
    }
  }
  const codes = asRecord(raw.codes);
  if (codes) {
    for (const [address, code] of Object.entries(codes)) {
      const hex = asString(code);
      if (hex) chain.codes[address.toLowerCase()] = hex;
    }
  }
  const callResults = asRecord(raw.callResults);
  if (callResults) {
    for (const [key, result] of Object.entries(callResults)) {
      const hex = asString(result);
      if (hex) chain.callResults[key.toLowerCase()] = hex;
    }
  }
  const receipts = asRecord(raw.receipts);
  if (receipts) {
    for (const [txHash, receipt] of Object.entries(receipts)) {
      chain.receipts[txHash.toLowerCase()] = receipt;
    }
  }
}

function applySolanaSeed(cluster: SolanaClusterState, raw: Record<string, unknown>): void {
  const genesisHash = asString(raw.genesisHash);
  if (genesisHash) cluster.genesisHash = genesisHash;
  const slot = asNumber(raw.slot);
  if (slot !== undefined) cluster.slot = slot;
  const blockhash = asString(raw.blockhash);
  if (blockhash) cluster.blockhash = blockhash;
  const firstAvailableBlock = asNumber(raw.firstAvailableBlock);
  if (firstAvailableBlock !== undefined) cluster.firstAvailableBlock = firstAvailableBlock;
  const proxyTo = asString(raw.proxyTo);
  if (proxyTo !== undefined) cluster.proxyTo = proxyTo || undefined;
  const balances = asRecord(raw.balances);
  if (balances) {
    for (const [pubkey, lamports] of Object.entries(balances)) {
      const amount = asNumber(lamports);
      if (amount !== undefined) cluster.balances[pubkey] = amount;
    }
  }
  const accounts = asRecord(raw.accounts);
  if (accounts) {
    for (const [pubkey, account] of Object.entries(accounts)) {
      cluster.accounts[pubkey] = account;
    }
  }
  const signatures = asRecord(raw.signatures);
  if (signatures) {
    for (const [address, list] of Object.entries(signatures)) {
      if (Array.isArray(list)) cluster.signatures[address] = list.map((entry: unknown) => entry);
    }
  }
  const transactions = asRecord(raw.transactions);
  if (transactions) {
    for (const [sig, tx] of Object.entries(transactions)) {
      cluster.transactions[sig] = tx;
    }
  }
}

function applySeed(state: RpcState, raw: Record<string, unknown>): void {
  const family = asString(raw.family);
  const key = asString(raw.key);
  if (family === "evm" && key && isEvmChainKey(key)) {
    applyEvmSeed(state.evm[key], raw);
    return;
  }
  if (family === "solana" && key && isSolanaClusterKey(key)) {
    applySolanaSeed(state.solana[key], raw);
  }
}

async function handleRequest(req: ParsedRequest, res: ServerResponse, ctx: EmulatorContext<RpcState>): Promise<void> {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "method_not_allowed" });
    return;
  }
  const target = resolveTarget(req);
  if (!target) {
    sendJson(res, 404, { error: "unknown_rpc_target" });
    return;
  }
  const state = ctx.getState();
  if (target.family === "evm") {
    const chain = state.evm[target.key];
    if (chain.proxyTo) {
      await proxyUpstream(chain.proxyTo, req.rawBytes, res);
      return;
    }
    handleRpcBody(req, res, (method, params) => dispatchEvmCall(chain, method, params));
    return;
  }
  const cluster = state.solana[target.key];
  if (cluster.proxyTo) {
    await proxyUpstream(cluster.proxyTo, req.rawBytes, res);
    return;
  }
  handleRpcBody(req, res, (method, params) => dispatchSolanaCall(cluster, method, params));
}

export async function createRpcEmulator(options?: EmulatorOptions): Promise<RpcEmulator> {
  const server = await createEmulatorServer<RpcState>({
    options,
    createInitial: () => createInitialState(),
    onControl: (req, res, ctx) => {
      if (req.pathname === "/__control/seed" && req.method === "POST") {
        const body = asRecord(req.body);
        if (body) applySeed(ctx.getState(), body);
        ctx.save();
        sendJson(res, 200, { ok: true, namespace: ctx.namespace });
        return true;
      }
      return false;
    },
    onRequest: handleRequest,
  });

  return {
    ...server,
    setEvmProxy: (chain, upstreamUrl, namespace) => {
      server.getState(namespace).evm[chain].proxyTo = upstreamUrl;
    },
    setSolanaProxy: (cluster, upstreamUrl, namespace) => {
      server.getState(namespace).solana[cluster].proxyTo = upstreamUrl;
    },
  };
}
