// spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"
import { type Hex, decodeFunctionData, encodeAbiParameters, pad, parseAbi, toEventSelector } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const account = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
export const payerAddress = account.address.toLowerCase();
const depositedTopic = toEventSelector("Deposited(uint256,bytes32,address,address,uint128,address)");
export const depositAbi = parseAbi(["function deposit(bytes32 item, address token, uint128 amount, address keptTo) returns (uint256 id)", "function approve(address,uint256) returns (bool)"]);

const quantity = (value: bigint) => `0x${value.toString(16)}`;
const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;
const blockHash = (block: bigint) => `0x${block.toString(16).padStart(64, "b")}`;

interface Mined {
  readonly hash: string;
  readonly from: string;
  readonly to: string;
  readonly input: string;
  readonly block: bigint;
  readonly logs: ReadonlyArray<{ address: string; topics: string[]; data: string }>;
}

export function fakeChain(options: { atomic: boolean; balance?: bigint; gas?: bigint; unclear?: boolean; batchError?: Error; edit?: (call: { to: string; data: string }) => { to: string; data: string } }) {
  let chain = 1n;
  let finalized = 0n;
  const allowances = new Map<string, bigint>();
  const mined: Mined[] = [];
  const seen: string[] = [];
  const savedAtPrompt: Array<string | null> = [];
  let watchedKey = "";
  const mine = (transaction: { to: string; data: string }) => {
    const block = BigInt(mined.length + 10);
    const decoded = decodeFunctionData({ abi: depositAbi, data: transaction.data as Hex });
    const logs = [];
    if (decoded.functionName === "approve") allowances.set(transaction.to.toLowerCase(), BigInt(decoded.args[1]));
    else {
      const [item, token, amount, keptTo] = decoded.args;
      logs.push({ address: transaction.to, topics: [depositedTopic, word(1n), item, pad(payerAddress as Hex)], data: encodeAbiParameters([{ type: "address" }, { type: "uint128" }, { type: "address" }], [token, amount, keptTo]) });
    }
    const entry: Mined = { hash: `0x${(mined.length + 1).toString(16).padStart(64, "c")}`, from: payerAddress, to: transaction.to, input: transaction.data, block, logs };
    mined.push(entry);
    return entry;
  };
  const provider = {
    request({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) {
      return Promise.resolve().then(() => {
        seen.push(method);
        const [first] = params as ReadonlyArray<Record<string, unknown>>;
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.address];
        if (method === "eth_chainId") return quantity(chain);
        if (method === "wallet_switchEthereumChain") {
          chain = BigInt(String(first?.chainId));
          return null;
        }
        if (method === "eth_getCode") return "0x6080";
        if (method === "eth_call") {
          const data = String(first?.data);
          if (data.startsWith("0x70a08231")) return word(options.balance ?? 10n ** 30n);
          if (data.startsWith("0xdd62ed3e")) return word(allowances.get(String(first?.to).toLowerCase()) ?? 0n);
          return word(0n);
        }
        if (method === "eth_getBalance" && options.gas !== undefined) return quantity(options.gas);
        if (method === "eth_estimateGas") return "0x5208";
        if (method === "wallet_getCapabilities") return options.atomic ? { [quantity(chain)]: { atomic: { status: "supported" } } } : {};
        if (method === "eth_sendTransaction") {
          savedAtPrompt.push(sessionStorage.getItem(watchedKey));
          if (options.unclear === true) throw Object.assign(new Error("The wallet lost the request."), { code: -32603 });
          const asked = first as unknown as { to: string; data: string };
          return mine(options.edit?.(asked) ?? asked).hash;
        }
        if (method === "wallet_sendCalls") {
          savedAtPrompt.push(sessionStorage.getItem(watchedKey));
          if (options.batchError !== undefined) throw options.batchError;
          const last = (first as unknown as { calls: Array<{ to: string; data: string }> }).calls.map(mine).at(-1);
          return { id: `batch-${last?.hash ?? ""}` };
        }
        if (method === "wallet_getCallsStatus") return { status: 200, receipts: [{ transactionHash: String(params[0]).slice(6) }] };
        if (method === "eth_getTransactionReceipt") {
          const entry = mined.find((item) => item.hash === params[0]);
          return entry === undefined ? null : { status: "0x1", transactionHash: entry.hash, blockNumber: quantity(entry.block), blockHash: blockHash(entry.block), logs: entry.logs.map((log, index) => ({ ...log, blockNumber: quantity(entry.block), blockHash: blockHash(entry.block), transactionHash: entry.hash, logIndex: quantity(BigInt(index)), removed: false })) };
        }
        if (method === "eth_getTransactionByHash") {
          const entry = mined.find((item) => item.hash === params[0]);
          return entry === undefined ? null : { from: entry.from, to: entry.to, input: entry.input, value: "0x0" };
        }
        if (method === "eth_getBlockByNumber") return params[0] === "finalized" ? { number: quantity(finalized), hash: blockHash(finalized) } : { number: params[0], hash: blockHash(BigInt(String(params[0]))) };
        throw Object.assign(new Error(`unsupported ${method}`), { code: 4200 });
      });
    },
  };
  return {
    provider,
    seen,
    mined,
    savedAtPrompt,
    watch: (key: string) => {
      watchedKey = key;
    },
    finalize: () => {
      finalized = 1_000n;
    },
  };
}

export function announce(uuid: string, provider: unknown) {
  window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid, name: "Payer wallet", rdns: "test.payer", icon: "data:image/svg+xml,<svg/>" }, provider }) }));
}
