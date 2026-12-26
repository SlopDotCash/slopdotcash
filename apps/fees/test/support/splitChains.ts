import { Response } from "miniflare";
import { type Hex, concat, decodeFunctionData, encodeAbiParameters, encodeErrorResult, encodeEventTopics, encodeFunctionResult, erc20Abi, keccak256, parseTransaction, stringToHex, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Handler } from "@repo/platform/testing";
import { feeWallet } from "../../gen/backend__submissionFeeTerms.ts";
import { type CardLedger, sanctionsOracle } from "../../gen/fees__cardDeposits.ts";
import { sanctionsListAbi, splitDepositsAbi, submissionDepositsAbi } from "../../src/submissionFee/abi.ts";
import { STANDING_DEPOSIT_CONTRACT, STANDING_DEPOSIT_LEDGER } from "../../src/submissionFee/standingTerms.ts";
import { contract as sharedContract, payer, usdg } from "./submissionFee.vibe";

export { type Hex, payer, sharedContract, usdg };
export const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" as Hex
export const slop = "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae" as Hex
export const foreign = "0x000000000000000000000000000000000000beef" as Hex
export const slopWallet = feeWallet.toLowerCase() as Hex
export const project = "0x00000000000000000000000000000000000000b1" as Hex
export const other = "0x00000000000000000000000000000000000000b2" as Hex
export const baseSplit = "0x00000000000000000000000000000000000000c1" as Hex
export const robinhoodSplit = "0x00000000000000000000000000000000000000c2" as Hex
export const nextSplit = "0x00000000000000000000000000000000000000c9" as Hex
export const standingContract = STANDING_DEPOSIT_CONTRACT.toLowerCase() as Hex
export const resolverKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
export const resolver = privateKeyToAccount(resolverKey).address.toLowerCase() as Hex
export const five = 5_000_000n
export const cards: ReadonlyArray<CardLedger> = [
  { ledger: "base-split", chain: "base-mainnet", contract: baseSplit, startBlock: 60_000_000, feeWallet, closed: false },
  { ledger: "robinhood-split", chain: "robinhood-mainnet", contract: robinhoodSplit, startBlock: 130_000_000, feeWallet, closed: false },
]
export const ledgers = [
  ["base-mainnet", sharedContract, 60_000_000], ["base-split", baseSplit, 60_000_000],
  ["robinhood-mainnet", sharedContract, 130_000_000], [STANDING_DEPOSIT_LEDGER, standingContract, 130_000_000], ["robinhood-split", robinhoodSplit, 130_000_000],
] as const

export interface Held { readonly payer: Hex; readonly token: Hex; readonly amount: bigint; readonly keptTo: Hex; readonly item: Hex; readonly depositedAt: bigint; readonly state: number }
export interface Log { readonly address: Hex; readonly topics: ReadonlyArray<Hex>; readonly data: Hex }
export interface Wire { readonly block: number; readonly tx: Hex; readonly logs: ReadonlyArray<Log> }

export interface Chain {
  readonly chainId: number
  latest: number
  behind: number
  nonce: number
  wires: Wire[]
  readonly held: Map<string, Held>
  readonly refuses: Set<string>
  terms: { readonly feeWallet: Hex; readonly PROJECT_BPS: bigint; readonly resolver: Hex }
  gasPerDeposit: boolean
  readonly listed: Set<string>
  readonly unlisted: Map<string, Hex>
  readonly asked: string[]
  readonly sent: Hex[]
}

const none: Held = { payer: "0x0000000000000000000000000000000000000000", token: "0x0000000000000000000000000000000000000000", amount: 0n, keptTo: "0x0000000000000000000000000000000000000000", item: toHex(0n, { size: 32 }), depositedAt: 0n, state: 0 }

function blockHash(n: number) {
  return concat([toHex(1, { size: 7 }), toHex(n, { size: 25 })])
}

/** @throws {never} */
function callIds(data: Hex) {
  const call = decodeFunctionData({ abi: submissionDepositsAbi, data })
  return call.functionName === "resolveMany" ? call.args[0].map((id, index) => ({ id: Number(id), refund: call.args[1][index] === true })) : []
}

/** @throws {never} */
export function idsOf(raw: Hex) {
  return callIds(parseTransaction(raw).data ?? "0x")
}

/** @throws {never} */
export function keyOf(contract: Hex, id: number | bigint) {
  return `${contract}:${id}`
}

/** @throws {never} */
export function chainRpc(chain: Chain): Handler {
  const block = (n: number) => ({ number: toHex(n), hash: blockHash(n), parentHash: blockHash(n - 1), timestamp: toHex(1_800_000_000), baseFeePerGas: toHex(1_000_000), transactions: chain.wires.filter((wire) => wire.block === n).map((wire) => wire.tx) })
  const logsOf = (wire: Wire) => wire.logs.map((log, index) => ({ ...log, blockNumber: toHex(wire.block), blockHash: blockHash(wire.block), transactionHash: wire.tx, transactionIndex: "0x0", logIndex: toHex(index), removed: false }))
  return async (request) => {
    const call = JSON.parse(await request.text()) as { readonly id: unknown; readonly method: string; readonly params: ReadonlyArray<unknown> }
    const answered = (result: unknown) => Response.json({ jsonrpc: "2.0", id: call.id, result })
    const refused = (code: number, message: string, data?: Hex) => Response.json({ jsonrpc: "2.0", id: call.id, error: { code, message, ...data === undefined ? {} : { data } } })
    switch (call.method) {
      case "eth_chainId": return answered(toHex(chain.chainId))
      case "eth_getBlockByNumber": {
        const tag = String(call.params[0])
        return answered(block(tag === "latest" ? chain.latest : tag === "finalized" ? chain.latest - chain.behind : Number(BigInt(tag))))
      }
      case "eth_getLogs": {
        const filter = call.params[0] as { readonly address: string | ReadonlyArray<string>; readonly fromBlock: string; readonly toBlock: string }
        const address = String(filter.address).toLowerCase()
        const [from, to] = [Number(BigInt(filter.fromBlock)), Number(BigInt(filter.toBlock))]
        return answered(chain.wires.filter((wire) => wire.block >= from && wire.block <= to).flatMap((wire) => logsOf(wire).filter((log) => log.address === address)))
      }
      case "eth_call": {
        const sent = call.params[0] as { readonly to: Hex; readonly data: Hex }
        const to = sent.to.toLowerCase() as Hex
        if (to === sanctionsOracle.toLowerCase()) {
          const { args: [account] } = decodeFunctionData({ abi: sanctionsListAbi, data: sent.data })
          const person = account.toLowerCase()
          chain.asked.push(person)
          const odd = chain.unlisted.get(person)
          if (odd === "0xdead") return refused(-32000, "list is down")
          return answered(odd ?? encodeFunctionResult({ abi: sanctionsListAbi, functionName: "isSanctioned", result: chain.listed.has(person) }))
        }
        const decoded = decodeFunctionData({ abi: [...submissionDepositsAbi, ...splitDepositsAbi], data: sent.data })
        if (decoded.functionName === "PROJECT_BPS") return answered(encodeFunctionResult({ abi: splitDepositsAbi, functionName: "PROJECT_BPS", result: chain.terms.PROJECT_BPS }))
        if (decoded.functionName === "feeWallet" || decoded.functionName === "resolver") return answered(encodeFunctionResult({ abi: splitDepositsAbi, functionName: decoded.functionName, result: chain.terms[decoded.functionName] }))
        if (decoded.functionName === "deposits") return answered(encodeFunctionResult({ abi: submissionDepositsAbi, functionName: "deposits", result: chain.held.get(keyOf(to, decoded.args[0])) ?? none }))
        if (decoded.functionName !== "resolveMany") return refused(-32601, "unexpected call")
        const blocked = decoded.args[0].find((id) => chain.refuses.has(keyOf(to, id)))
        return blocked === undefined ? answered("0x") : refused(3, "execution reverted", encodeErrorResult({ abi: submissionDepositsAbi, errorName: "PayoutFailed", args: [blocked] }))
      }
      case "eth_getTransactionCount": return answered(toHex(chain.nonce))
      case "eth_estimateGas": return answered(toHex(100_000 * (chain.gasPerDeposit ? callIds((call.params[0] as { readonly data: Hex }).data).length : 1)))
      case "eth_maxPriorityFeePerGas": return answered("0x0")
      case "eth_sendRawTransaction": {
        const raw = String(call.params[0]) as Hex
        if (!chain.sent.includes(raw)) chain.sent.push(raw)
        return answered(keccak256(raw))
      }
      case "eth_getTransactionReceipt": {
        const wire = chain.wires.find((each) => each.tx === String(call.params[0]))
        const raw = chain.sent.find((sent) => keccak256(sent) === wire?.tx)
        return answered(wire === undefined ? null : { transactionHash: wire.tx, blockHash: blockHash(wire.block), blockNumber: toHex(wire.block), transactionIndex: "0x0", status: "0x1", from: resolver, to: raw === undefined ? sharedContract : parseTransaction(raw).to?.toLowerCase(), gasUsed: "0x1", logs: logsOf(wire) })
      }
      case "eth_getTransactionByHash": return answered(null)
      default: return refused(-32601, `unexpected ${call.method}`)
    }
  }
}

function mined(chain: Chain, tx: Hex, logs: ReadonlyArray<Log>) {
  chain.latest += 1
  chain.wires = [...chain.wires, { block: chain.latest, tx, logs }]
}

/** @throws {never} */
export function pay(chain: Chain, contract: Hex, id: number, item: Hex, options: { readonly token?: Hex; readonly amount?: bigint; readonly keptTo?: Hex; readonly by?: Hex } = {}) {
  const { token = chain.chainId === 8453 ? usdc : usdg, amount = five, keptTo = project, by = payer } = options
  chain.held.set(keyOf(contract, id), { payer: by, token, amount, keptTo, item, depositedAt: 1n, state: 1 })
  mined(chain, keccak256(stringToHex(`${contract}:${id}`)), [{
    address: contract,
    topics: encodeEventTopics({ abi: submissionDepositsAbi, eventName: "Deposited", args: { id: BigInt(id), item, payer: by } }) as ReadonlyArray<Hex>,
    data: encodeAbiParameters([{ type: "address" }, { type: "uint128" }, { type: "address" }], [token, amount, keptTo]),
  }])
}

function transferred(from: Hex, held: Held, to: Hex, amount: bigint): Log {
  return { address: held.token, topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from, to } }) as ReadonlyArray<Hex>, data: encodeAbiParameters([{ type: "uint256" }], [amount]) }
}

export type Split = (held: Held) => ReadonlyArray<readonly [Hex, bigint]>

const asContract: Split = (held) => held.keptTo === slopWallet ? [[slopWallet, held.amount]] : [[held.keptTo, held.amount * 3n / 4n], [slopWallet, held.amount - held.amount * 3n / 4n]]

/** @throws {never} */
export function mine(chain: Chain, split: Split = asContract) {
  const raw = chain.sent[chain.sent.length - 1] ?? "0x"
  const contract = (parseTransaction(raw).to ?? "0x").toLowerCase() as Hex
  chain.nonce += 1
  mined(chain, keccak256(raw), idsOf(raw).flatMap(({ id, refund }) => {
    const held = chain.held.get(keyOf(contract, id)) ?? none
    chain.held.set(keyOf(contract, id), { ...held, state: 2 })
    const payouts = refund ? [[held.payer, held.amount] as const] : [baseSplit, robinhoodSplit, nextSplit].includes(contract) ? split(held) : [[held.keptTo, held.amount] as const]
    return [
      ...payouts.map(([to, amount]) => transferred(contract, held, to, amount)),
      { address: contract, topics: encodeEventTopics({ abi: submissionDepositsAbi, eventName: "Resolved", args: { id: BigInt(id) } }) as ReadonlyArray<Hex>, data: encodeAbiParameters([{ type: "bool" }], [refund]) },
    ]
  }))
}

/** @throws {never} */
export function chainAt(chainId: number, latest: number): Chain {
  return { chainId, latest, behind: 0, nonce: 7, wires: [], held: new Map(), refuses: new Set(), terms: { feeWallet: slopWallet, PROJECT_BPS: 7500n, resolver }, gasPerDeposit: false, listed: new Set(), unlisted: new Map(), asked: [], sent: [] };
}

/** @throws {never} */
export function word(value: number): Hex {
  return toHex(value, { size: 32 });
}

/** @throws {never} */
export function hashOf(text: string): Hex {
  return keccak256(stringToHex(text));
}

/** @throws {never} */
export function sentTo(raw: Hex) {
  const { nonce, to } = parseTransaction(raw);
  return { nonce, to: to?.toLowerCase(), entries: idsOf(raw) };
}

/** @throws {never} */
export function packedItem(repositoryId: number, pullNumber: number): Hex {
  return keccak256(concat([stringToHex("slop-card-v1"), toHex(repositoryId, { size: 8 }), toHex(pullNumber, { size: 8 })]));
}
