import { readFile } from "node:fs/promises";
import { REVIEWED_PRIZE_FACTORIES, type ReviewedPrizeFactory } from "@repo/platform/chain/reviewed";
import { forgeBuild } from "@repo/platform/testing/chains";
import type { PrizePot } from "@repo/settlement/client";
import type { Bytes32, EvmAddress } from "@repo/settlement/chain/evm/abi";
import { createPrizeCalldata } from "@repo/settlement/chain/evm/prizeFactory";
import { Effect, ManagedRuntime } from "effect";
import { type Abi, encodeFunctionData, erc20Abi } from "viem";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { walletChoiceServicesOver, WalletChoice } from "../src/wallets/core/discovery.vibe";
import { connectEvm } from "../src/wallets/core/evm.vibe";
import type { Announcement, WalletSource } from "../src/wallets/core/injected.ts";
import { commitPicksTx, createPrizeTx, depositPrize, objectSplitTx, prizeWalletMessages, withdrawUnusedTx } from "../src/wallets/prize/prizeVault.vibe";

const contracts = new URL("../../contracts/evm", import.meta.url).pathname
const sponsor = "0x00000000000000000000000000000000000000a1"
const stranger = "0x00000000000000000000000000000000000000b2"
const factory = "0x00000000000000000000000000000000000000fa"
const vault = "0x00000000000000000000000000000000000000ce"
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"
const prizeId = `0x${"5".repeat(64)}` as const
const base = 8453
const robinhood = 4663
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`

let vaultAbi: Abi
let factoryAbi: Abi
let build: Awaited<ReturnType<typeof forgeBuild>> | undefined
const reviewed = REVIEWED_PRIZE_FACTORIES as ReviewedPrizeFactory[]
const baseFactory: ReviewedPrizeFactory = {
  network: "base-mainnet", sourceCommit: "0".repeat(40), factory: factory as EvmAddress, factoryCodeSha256: "0".repeat(64), deployerCodeSha256: "0".repeat(64), vaultCodeSha256: "0".repeat(64),
} as ReviewedPrizeFactory

beforeAll(async () => {
  build = await forgeBuild(contracts, ["src/PrizeVault.sol"])
  const artifact = async (name: string) => (JSON.parse(await readFile(`${build?.out}/PrizeVault.sol/${name}.json`, "utf8")) as { abi: Abi }).abi
  vaultAbi = await artifact("PrizeVault")
  factoryAbi = await artifact("PrizeFactory")
  reviewed.unshift(baseFactory)
}, 240_000)

afterAll(async () => {
  reviewed.splice(reviewed.indexOf(baseFactory), 1)
  await build?.close()
})

const pot = (fields: Partial<PrizePot> = {}): PrizePot => ({
  id: "pz_1", title: "Fix the parser", description: "Prize for parser work in the window.", sponsor: { login: "octo", githubId: "1" },
  repositories: [], network: "base-mainnet", token: usdc, rule: "picks", statedAmount: "100000000", windowStart: 1_800_000_000, windowEnd: 1_800_600_000,
  payoutDeadline: 1_801_800_000, prizeId, status: "registered", vault, owner: sponsor, ...fields,
})

interface Wallet {
  readonly seen: Array<{ readonly method: string; readonly params: ReadonlyArray<unknown> }>
  chain: number
}

function walletOn(address: string, chain: number, options: { readonly switches?: boolean; readonly atomic?: boolean; readonly allowance?: bigint } = {}) {
  const wallet: Wallet = { seen: [], chain }
  let sent = 0
  const provider = {
    request: ({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) => new Promise<unknown>((resolve) => resolve(answer(method, params))),
  }
  function answer(method: string, params: ReadonlyArray<unknown>): unknown {
    wallet.seen.push({ method, params })
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [address]
    if (method === "eth_chainId") return `0x${wallet.chain.toString(16)}`
    if (method === "wallet_switchEthereumChain") {
      if (options.switches === false) throw Object.assign(new Error("Unrecognized chain ID."), { code: 4902 })
      wallet.chain = Number((params[0] as { chainId: string }).chainId)
      return null
    }
    if (method === "eth_call") return `0x${(options.allowance ?? 0n).toString(16).padStart(64, "0")}`
    if (method === "eth_estimateGas") return "0x5208"
    if (method === "wallet_getCapabilities") return options.atomic === true ? { [`0x${base.toString(16)}`]: { atomic: { status: "supported" } } } : {}
    if (method === "wallet_sendCalls") return { id: "batch-1" }
    if (method === "eth_sendTransaction") { sent += 1; return hash(sent) }
    throw new Error(`unexpected ${method}`)
  }
  const announcement: Announcement = { uuid: "00000000-0000-4000-8000-000000000001", name: "Test wallet", rdns: "test.wallet", icon: "", provider }
  const source: WalletSource = {
    listen: () => ({ announcements: [announcement], standard: () => [], changed: (signal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true })), stop: () => undefined }),
    legacyEvm: () => [],
    legacySolana: () => [],
  }
  const runtime = ManagedRuntime.make(walletChoiceServicesOver(source))
  const run = <A, E>(act: (connection: { readonly id: number; readonly address: string }) => Effect.Effect<A, E, WalletChoice>) => runtime.runPromise(Effect.gen(function* () {
    const choice = yield* WalletChoice
    const id = (yield* choice.current()).find((offer) => offer.name === "Test wallet")?.id ?? 0
    const connection = yield* connectEvm(id, false)
    wallet.seen.length = 0
    return yield* Effect.match(act(connection), { onFailure: (error) => ({ refused: (error as { message?: string }).message }), onSuccess: (value) => ({ value }) })
  }))
  return { wallet, run, dispose: () => runtime.dispose() }
}

const sends = (wallet: Wallet) => wallet.seen.filter(({ method }) => method === "eth_sendTransaction" || method === "wallet_sendCalls").map(({ method, params }) => ({ method, call: params[0] }))
const methods = (wallet: Wallet) => wallet.seen.map(({ method }) => method)
const entries = [{ actorId: 42n, gross: 60_000_000n, sourceDigest: `0x${"a".repeat(64)}` as const }, { actorId: 43n, gross: 40_000_000n, sourceDigest: `0x${"b".repeat(64)}` as const }]
const attestation = `0x${"cd".repeat(65)}` as const

// spec/contracts/evmPrize.md, "Story: Create and fund a prize pot"; spec/contracts/evmPrize.md, "Story: Award the pot only after the window closes"; spec/contracts/evmPrize.md, "Story: Pay awards and release what is left"; spec/frontend/wallets.md, "A prompt uses the selected provider object and refuses after an account or chain change"
describe("A sponsor creates, funds, awards and releases a prize pot from a wallet", () => {
  it('calldata equals the forge ABI encoding for each call (spec/contracts/evmPrize.md, "The caller becomes the owner of a prize over an allowed token whose window ends in the future and whose payout deadline falls 14 to 90 days after it"; spec/contracts/evmPrize.md, "Anyone deposits the exact amount until the window ends, and a deposit gives no refund right")', async () => {
    const created = { prizeId: prizeId as unknown as Bytes32, token: usdc as EvmAddress, windowStart: 1_800_000_000n, windowEnd: 1_800_600_000n, payoutDeadline: 1_801_800_000n, rule: 1 as const, statedAmount: 100_000_000n }
    const draft = pot({ status: "draft", vault: undefined, owner: undefined, createCall: { to: factory, data: createPrizeCalldata(created) } })
    const owner = walletOn(sponsor, base, { atomic: true })
    const create = await owner.run((connection) => createPrizeTx(connection, draft, Effect.void))
    const createdSends = sends(owner.wallet)
    const deposit = await owner.run((connection) => depositPrize(connection, pot(), 100_000_000n, Effect.void))
    const depositSends = sends(owner.wallet)
    const commit = await owner.run((connection) => commitPicksTx(connection, pot(), 1, entries, attestation, Effect.void))
    const commitSends = sends(owner.wallet)
    const objected = await owner.run((connection) => objectSplitTx(connection, pot({ rule: "split" }), Effect.void))
    const objectSends = sends(owner.wallet)
    const withdrawn = await owner.run((connection) => withdrawUnusedTx(connection, pot(), 25_000_000n, Effect.void))
    const withdrawSends = sends(owner.wallet)
    await owner.dispose()
    const vaultCall = (functionName: string, args: ReadonlyArray<unknown>) => ({ from: sponsor, to: vault, data: encodeFunctionData({ abi: vaultAbi, functionName, args: [...args] }), value: "0x0" })
    expect({ create, createdSends, deposit, depositSends, commit, commitSends, objected, objectSends, withdrawn, withdrawSends }).toStrictEqual({
      create: { value: hash(1) },
      createdSends: [{ method: "eth_sendTransaction", call: { from: sponsor, to: factory, data: encodeFunctionData({ abi: factoryAbi, functionName: "createPrize", args: [prizeId, usdc, 1_800_000_000n, 1_800_600_000n, 1_801_800_000n, 1, 100_000_000n] }), value: "0x0" } }],
      deposit: { value: { kind: "batch", reference: "batch-1" } },
      depositSends: [{ method: "wallet_sendCalls", call: { version: "2.0.0", from: sponsor, chainId: `0x${base.toString(16)}`, atomicRequired: true, calls: [
        { to: usdc, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [vault, 100_000_000n] }), value: "0x0" },
        { to: vault, data: encodeFunctionData({ abi: vaultAbi, functionName: "deposit", args: [100_000_000n] }), value: "0x0" },
      ] } }],
      commit: { value: hash(2) },
      commitSends: [{ method: "eth_sendTransaction", call: vaultCall("commitPicks", [entries, 1, attestation]) }],
      objected: { value: hash(3) },
      objectSends: [{ method: "eth_sendTransaction", call: vaultCall("objectSplit", []) }],
      withdrawn: { value: hash(4) },
      withdrawSends: [{ method: "eth_sendTransaction", call: vaultCall("withdrawUnused", [25_000_000n]) }],
    })
  }, 240_000)

  it('a wallet without one-request batches approves, then deposits (spec/contracts/evmPrize.md, "Anyone deposits the exact amount until the window ends, and a deposit gives no refund right")', async () => {
    const funder = walletOn(stranger, base)
    const approval = await funder.run((connection) => depositPrize(connection, pot(), 100_000_000n, Effect.void))
    const approvalSends = sends(funder.wallet)
    await funder.dispose()
    const approved = walletOn(stranger, base, { allowance: 100_000_000n })
    const deposit = await approved.run((connection) => depositPrize(connection, pot(), 100_000_000n, Effect.void))
    const depositSends = sends(approved.wallet)
    await approved.dispose()
    expect({ approval, approvalSends, deposit, depositSends }).toStrictEqual({
      approval: { value: { kind: "approval", hash: hash(1) } },
      approvalSends: [{ method: "eth_sendTransaction", call: { from: stranger, to: usdc, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [vault, 100_000_000n] }), value: "0x0" } }],
      deposit: { value: { kind: "deposit", hash: hash(1) } },
      depositSends: [{ method: "eth_sendTransaction", call: { from: stranger, to: vault, data: encodeFunctionData({ abi: vaultAbi, functionName: "deposit", args: [100_000_000n] }), value: "0x0" } }],
    })
  }, 240_000)

  it('a wallet on another network is asked to switch first (spec/frontend/wallets.md, "A prompt uses the selected provider object and refuses after an account or chain change")', async () => {
    const moved = walletOn(sponsor, robinhood)
    const withdrawn = await moved.run((connection) => withdrawUnusedTx(connection, pot(), 25_000_000n, Effect.void))
    const order = methods(moved.wallet).filter((method) => method === "wallet_switchEthereumChain" || method === "eth_sendTransaction")
    await moved.dispose()
    const stuck = walletOn(stranger, robinhood, { switches: false })
    const refused = await stuck.run((connection) => depositPrize(connection, pot(), 100_000_000n, Effect.void))
    const stuckSends = sends(stuck.wallet)
    await stuck.dispose()
    expect({ withdrawn, order, refused, stuckSends }).toStrictEqual({
      withdrawn: { value: hash(1) },
      order: ["wallet_switchEthereumChain", "eth_sendTransaction"],
      refused: { refused: "Your wallet could not switch to Base (chain id 8453). Add or turn on that network in your wallet, then review again." },
      stuckSends: [],
    })
  }, 240_000)

  it('a non-owner wallet cannot commit picks, object or withdraw (spec/contracts/evmPrize.md, "The sponsor commits attested picks only between the window end and the payout deadline"; spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked")', async () => {
    const other = walletOn(stranger, robinhood)
    const asked: string[] = []
    const attempt = async <A, E>(act: Parameters<typeof other.run<A, E>>[0]) => {
      const result = await other.run(act)
      asked.push(...methods(other.wallet))
      return result
    }
    const refusals = [
      await attempt((connection) => commitPicksTx(connection, pot(), 1, entries, attestation, Effect.void)),
      await attempt((connection) => objectSplitTx(connection, pot({ rule: "split" }), Effect.void)),
      await attempt((connection) => withdrawUnusedTx(connection, pot(), 25_000_000n, Effect.void)),
    ]
    await other.dispose()
    expect({ refusals, asked }).toStrictEqual({ refusals: Array.from({ length: 3 }, () => ({ refused: prizeWalletMessages.notOwner })), asked: [] })
    expect(prizeWalletMessages.notOwner).toBe("Connect the wallet that created this prize.")
  }, 240_000)

  it('a pot naming a factory Slop has not reviewed is never sent to the wallet (spec/contracts/evmPrize.md, "The caller becomes the owner of a prize over an allowed token whose window ends in the future and whose payout deadline falls 14 to 90 days after it")', async () => {
    const owner = walletOn(sponsor, base)
    const draft = (to: string, network: PrizePot["network"] = "base-mainnet") => pot({ status: "draft", network, vault: undefined, owner: undefined, createCall: { to, data: "0x" } })
    const refusals = [
      await owner.run((connection) => createPrizeTx(connection, draft("0x00000000000000000000000000000000000000fb"), Effect.void)),
      await owner.run((connection) => createPrizeTx(connection, draft(factory, "robinhood-mainnet"), Effect.void)),
    ]
    const asked = methods(owner.wallet)
    await owner.dispose()
    expect({ refusals, asked }).toStrictEqual({ refusals: Array.from({ length: 2 }, () => ({ refused: prizeWalletMessages.unreviewedFactory })), asked: [] })
  }, 240_000)

  it('a creation call whose calldata names other terms than the pot is never sent to the wallet (spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/contracts/evmPrize.md, "The caller becomes the owner of a prize over an allowed token whose window ends in the future and whose payout deadline falls 14 to 90 days after it")', async () => {
    const owner = walletOn(sponsor, base)
    const data = createPrizeCalldata({ prizeId: prizeId as unknown as Bytes32, token: usdc as EvmAddress, windowStart: 1_800_000_000n, windowEnd: 1_800_600_000n, payoutDeadline: 1_801_800_000n, rule: 1 as const, statedAmount: 200_000_000n })
    const draft = pot({ status: "draft", vault: undefined, owner: undefined, createCall: { to: factory, data } })
    const refusal = await owner.run((connection) => createPrizeTx(connection, draft, Effect.void))
    const asked = methods(owner.wallet)
    await owner.dispose()
    expect({ refusal, asked }).toStrictEqual({ refusal: { refused: prizeWalletMessages.mismatch }, asked: [] })
  }, 240_000)
})
