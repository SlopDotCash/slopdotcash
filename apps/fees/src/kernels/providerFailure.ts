// spec/fees/diagnostics.md, "A fee diagnostic starts only on protected main, reads the exact active Worker before and after, and writes nothing"; spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"

const providerMethods = {
  "evm-rpc": [
    "eth_blockNumber",
    "eth_call",
    "eth_chainId",
    "eth_estimateGas",
    "eth_feeHistory",
    "eth_getBalance",
    "eth_getBlockByNumber",
    "eth_getCode",
    "eth_getStorageAt",
    "eth_getTransactionByHash",
    "eth_getTransactionCount",
    "eth_sendRawTransaction",
    "eth_getTransactionReceipt",
    "eth_maxPriorityFeePerGas",
    "eth_gasPrice",
  ],
  "solana-rpc": [
    "getAccountInfo",
    "getBalance",
    "getLatestBlockhash",
    "getMultipleAccounts",
    "getTokenAccountsByOwner",
    "getFeeForMessage",
    "simulateTransaction",
    "getGenesisHash",
    "getBlockHeight",
    "getSlot",
    "getSignatureStatuses",
    "getSignaturesForAddress",
    "getTransaction",
    "getBlock",
    "sendTransaction",
  ],
  jupiter: ["quote", "swap"],
  kyberswap: ["routes", "route/build"],
} as const satisfies Readonly<Record<string, ReadonlyArray<string>>>;

export type Provider = keyof typeof providerMethods;

const providerStages = ["deployment-check", "rpc-response", "response-json"] as const;

export type ProviderStage = (typeof providerStages)[number];

export interface ProviderFailure {
  readonly provider: Provider;
  readonly stage: ProviderStage;
  readonly method?: string;
  readonly httpStatus?: number;
}

export type RpcProvider = "evm-rpc" | "solana-rpc";

export interface ProviderErrorLog {
  readonly error: string;
  readonly providerFailure?: ProviderFailure;
}

function fieldOf(value: object, key: string): unknown {
  return Object.hasOwn(value, key) ? (value as Readonly<Record<string, unknown>>)[key] : undefined;
}

const recordedName = (value: unknown): string => (typeof value === "string" ? value.trim().toLowerCase().replace(/[ _]/gu, "-") : "");

function recordedProvider(value: unknown): Provider | undefined {
  const recorded = recordedName(value);
  return Object.hasOwn(providerMethods, recorded) ? (recorded as Provider) : undefined;
}

function recordedStage(value: unknown): ProviderStage | undefined {
  const recorded = recordedName(value);
  return (providerStages as ReadonlyArray<string>).includes(recorded) ? (recorded as ProviderStage) : undefined;
}

/** @throws {never} */
export function sanitizeProviderFailure(value: unknown): ProviderFailure | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const provider = recordedProvider(fieldOf(value, "provider"));
  const stage = recordedStage(fieldOf(value, "stage"));
  if (provider === undefined || stage === undefined) return undefined;
  const method = fieldOf(value, "method");
  const httpStatus = fieldOf(value, "httpStatus");
  const listed: ReadonlyArray<string> = providerMethods[provider];
  const recordedMethod = typeof method === "string" ? listed.find((known) => known.toLowerCase() === method.trim().toLowerCase()) : undefined;
  return {
    provider,
    stage,
    ...(recordedMethod !== undefined ? { method: recordedMethod } : {}),
    ...(typeof httpStatus === "number" && Number.isSafeInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? { httpStatus } : {}),
  };
}

const noted = new WeakMap<object, ProviderFailure>();

/** @throws {never} */
export function noteProviderFailure<T extends object>(error: T, failure: ProviderFailure): T {
  const kept = sanitizeProviderFailure(failure);
  if (kept !== undefined) noted.set(error, kept);
  return error;
}

/** @throws {never} */
export function httpFailureStatus(message: unknown): number | undefined {
  if (typeof message !== "string") return undefined;
  const match = /^RPC HTTP failure: (\d{3})$/iu.exec(message.trim())?.[1];
  if (match === undefined) return undefined;
  const status = Number(match);
  return status >= 100 && status <= 599 ? status : undefined;
}

function rpcFailure(error: object, rawRpc: RpcProvider): ProviderFailure | undefined {
  const rpc = recordedName(rawRpc) as RpcProvider;
  const tag = recordedName(fieldOf(error, "_tag")).replace(/-/gu, "");
  const method = fieldOf(error, "method");
  if (tag === "rpcunavailable") {
    const httpStatus = httpFailureStatus(fieldOf(error, "message"));
    if (httpStatus === undefined || (rpc === "evm-rpc" && httpStatus !== 401 && httpStatus !== 403)) return undefined;
    return sanitizeProviderFailure({ provider: rpc, stage: "rpc-response", method, httpStatus });
  }
  const issue = fieldOf(error, "issue");
  if (tag === "rpcmalformed" && rpc === "solana-rpc" && typeof issue === "string" && issue.trim().toLowerCase() === "answer is not JSON".toLowerCase())
    return sanitizeProviderFailure({ provider: rpc, stage: "response-json", method });
  return undefined;
}

/** @throws {never} */
export function providerFailureOf(error: unknown, rpc: RpcProvider): ProviderFailure | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  return noted.get(error) ?? rpcFailure(error, rpc);
}

/** @throws {never} */
export function carryProviderFailure<T extends object>(from: unknown, to: T, rpc: RpcProvider): T {
  const failure = providerFailureOf(from, rpc);
  return failure === undefined ? to : noteProviderFailure(to, failure);
}

/** @throws {never} */
export function providerErrorLog(error: unknown, rpc: RpcProvider, fallback: string): ProviderErrorLog {
  const failure = providerFailureOf(error, rpc);
  if (failure === undefined) return { error: fallback };
  const label = failure.stage === "response-json" && failure.provider !== "kyberswap"
    ? "unparseable response"
    : failure.httpStatus === undefined
      ? "provider request failed"
      : `HTTP ${failure.httpStatus}`;
  return { error: label, providerFailure: failure };
}

/** @throws {never} */
export function rpcProviderOf(network: string): RpcProvider {
  const recorded = recordedName(network);
  return recorded === "solana" || recorded.startsWith("solana-") ? "solana-rpc" : "evm-rpc";
}
