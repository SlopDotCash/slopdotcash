import { Response } from "miniflare";
import { type Hex, decodeFunctionData, encodeEventTopics, encodeFunctionResult, erc20Abi, keccak256, parseTransaction, recoverTransactionAddress, toHex } from "viem";
import type { Handler } from "@repo/platform/testing";
import { sanctionsOracle } from "../../gen/fees__cardDeposits.ts";
import { slopToken } from "../../src/runtime/pins.ts";
import { sanctionsListAbi } from "../../src/submissionFee/abi.ts";

export interface PaymentChain {
  readonly chainId: number;
  readonly token: Hex;
  readonly wallet: Hex;
  balance: bigint;
  slop: bigint;
  baseFee: bigint;
  latest: number;
  time: number;
  finalized: number;
  nonce: number;
  reverts: boolean;
  lostSends: boolean;
  listDown: boolean;
  movesOther: boolean;
  transferAnswer: Hex;
  onOracle: () => void;
  readonly listed: Set<string>;
  readonly sent: Hex[];
  readonly mined: Map<Hex, { readonly block: number; readonly raw: Hex }>;
}

/** @throws {never} */
export function paymentChain(chainId: number, token: string, wallet: string): PaymentChain {
  return { chainId, token: token as Hex, wallet: wallet.toLowerCase() as Hex, balance: 1_000_000_000n, slop: 0n, baseFee: 1_000_000n, latest: 100, time: 1_800_000_000, finalized: 100, nonce: 4, reverts: false, lostSends: false, listDown: false, movesOther: false, transferAnswer: toHex(1n, { size: 32 }), onOracle: () => {}, listed: new Set(), sent: [], mined: new Map() };
}

const hashOf = (block: number) => toHex(block + 0x1000, { size: 32 });

/** @throws {never} */
export function land(chain: PaymentChain, raw: Hex, final = true) {
  chain.latest += 1;
  chain.mined.set(keccak256(raw), { block: chain.latest, raw });
  chain.nonce = Math.max(chain.nonce, (parseTransaction(raw).nonce ?? 0) + 1);
  if (final) chain.finalized = chain.latest;
  if (!chain.reverts) {
    const moved = decodeFunctionData({ abi: erc20Abi, data: parseTransaction(raw).data ?? "0x" });
    if (moved.functionName !== "transfer") return;
    if (parseTransaction(raw).to?.toLowerCase() === slopToken) chain.slop -= moved.args[1];
    else chain.balance -= moved.args[1];
  }
}

/** @throws {never} */
export function transferOf(raw: Hex) {
  const parsed = parseTransaction(raw);
  const call = decodeFunctionData({ abi: erc20Abi, data: parsed.data ?? "0x" });
  return call.functionName === "transfer" ? { token: parsed.to?.toLowerCase(), to: call.args[0].toLowerCase(), amount: Number(call.args[1]), nonce: parsed.nonce ?? 0 } : undefined;
}

/** @throws {never} */
export function paymentRpc(chain: PaymentChain): Handler {
  const block = (number: number) => ({ number: toHex(number), hash: hashOf(number), parentHash: hashOf(number - 1), timestamp: toHex(chain.time), baseFeePerGas: toHex(chain.baseFee), transactions: [...chain.mined].filter(([, each]) => each.block === number).map(([tx]) => tx) });
  const receiptOf = (tx: Hex, found: { readonly block: number; readonly raw: Hex }) => {
    const moved = transferOf(found.raw);
    const log = { address: moved?.token ?? chain.token, topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from: chain.wallet, to: moved?.to as Hex } }), data: toHex(BigInt((moved?.amount ?? 0) - (chain.movesOther ? 1 : 0)), { size: 32 }), blockNumber: toHex(found.block), blockHash: hashOf(found.block), transactionHash: tx, transactionIndex: "0x0", logIndex: "0x0", removed: false };
    return { transactionHash: tx, blockHash: hashOf(found.block), blockNumber: toHex(found.block), transactionIndex: "0x0", status: chain.reverts ? "0x0" : "0x1", from: chain.wallet, to: moved?.token ?? chain.token, contractAddress: null, gasUsed: toHex(50_000), effectiveGasPrice: toHex(1_000_000), l1Fee: "0x1", logs: chain.reverts ? [] : [log] };
  };
  return async (request) => {
    const call = JSON.parse(await request.text()) as { readonly id: unknown; readonly method: string; readonly params: ReadonlyArray<unknown> };
    const answered = (result: unknown) => Response.json({ jsonrpc: "2.0", id: call.id, result });
    const refused = (message: string) => Response.json({ jsonrpc: "2.0", id: call.id, error: { code: -32000, message } });
    const [first] = call.params;
    switch (call.method) {
      case "eth_chainId": return answered(toHex(chain.chainId));
      case "eth_getBlockByNumber": return answered(block(first === "latest" ? chain.latest : first === "finalized" || first === "safe" ? chain.finalized : Number(BigInt(String(first)))));
      case "eth_getBlockByHash": return answered(block(Number(BigInt(String(first))) - 0x1000));
      case "eth_getTransactionCount": {
        const final = [...chain.mined.values()].filter((each) => each.block > chain.finalized).length;
        return answered(toHex(call.params[1] === "finalized" ? chain.nonce - final : chain.nonce));
      }
      case "eth_estimateGas": return answered(toHex(50_000));
      case "eth_maxPriorityFeePerGas": return answered("0x0");
      case "eth_gasPrice": return answered(toHex(1_000_000));
      case "eth_getBalance": return answered(toHex(10n ** 18n));
      case "eth_call": {
        const { to, data } = first as { readonly to: string; readonly data: Hex };
        if (to.toLowerCase() === sanctionsOracle.toLowerCase()) {
          chain.onOracle();
          if (chain.listDown) return refused("the list is down");
          const { args: [person] } = decodeFunctionData({ abi: sanctionsListAbi, data });
          return answered(encodeFunctionResult({ abi: sanctionsListAbi, functionName: "isSanctioned", result: chain.listed.has(person.toLowerCase()) }));
        }
        if (to.toLowerCase() !== chain.token && !(to.toLowerCase() === slopToken && /^0x(70a08231|a9059cbb)/u.test(data))) return answered(toHex(1n, { size: 32 }));
        return answered(decodeFunctionData({ abi: erc20Abi, data }).functionName === "balanceOf" ? toHex(to.toLowerCase() === slopToken ? chain.slop : chain.balance, { size: 32 }) : chain.transferAnswer);
      }
      case "eth_sendRawTransaction": {
        const raw = String(first) as Hex;
        if (await recoverTransactionAddress({ serializedTransaction: raw as `0x02${string}` }).then((signer) => signer.toLowerCase() !== chain.wallet)) return refused("wrong signer");
        chain.sent.push(raw);
        return chain.lostSends ? refused("the node is busy") : answered(keccak256(raw));
      }
      case "eth_getTransactionReceipt": {
        const found = chain.mined.get(String(first) as Hex);
        return answered(found === undefined ? null : receiptOf(String(first) as Hex, found));
      }
      case "eth_getTransactionByHash": {
        const tx = String(first) as Hex;
        const found = chain.mined.get(tx);
        if (found === undefined) return answered(null);
        const parsed = parseTransaction(found.raw);
        return answered({ hash: tx, from: chain.wallet, to: parsed.to ?? chain.token, nonce: toHex(parsed.nonce ?? 0), input: parsed.data, value: "0x0", gas: toHex(parsed.gas ?? 0n), blockNumber: toHex(found.block), blockHash: hashOf(found.block), transactionIndex: "0x0" });
      }
      default: return refused(`unexpected ${call.method}`);
    }
  };
}
