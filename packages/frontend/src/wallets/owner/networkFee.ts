// spec/frontend/fundPool.md, "A vault creation stops before the wallet opens when the wallet cannot pay the network fee"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { type Chain, isChain, isNetworkKey, NETWORKS } from "@repo/settlement/kernels/networks";
import { CHAIN_NAMES } from "../../kernels/assetText.ts";
import { feeStops } from "../../../gen/frontend__fundPool.ts";

const quantityPattern = /^0x[0-9a-fA-F]{1,64}$/u;

const cheapGas: ReadonlySet<Chain> = new Set(["base", "robinhood"]);

/** @throws {never} */
export function networkFeeText(chain: string | undefined): string {
  if (chain === "solana") return "about 0.01 SOL";
  if (chain === undefined || !isChain(chain)) return "a little ETH";
  return `${cheapGas.has(chain) ? "about $1 of ETH" : "a little ETH"} on ${CHAIN_NAMES[chain]}`;
}

/** @throws {never} */
export function networkFeeOn(network: string): string {
  return networkFeeText(isNetworkKey(network) ? NETWORKS[network].chain : undefined);
}

/** @throws {never} */
function quantityOf(answer: unknown): bigint | undefined {
  return typeof answer === "string" && quantityPattern.test(answer) ? BigInt(answer) : undefined;
}

/** @throws {never} */
export function feeShort(balance: unknown, gas: unknown, price: unknown): boolean {
  const [held, units, each] = [quantityOf(balance), quantityOf(gas), quantityOf(price)];
  const read = held !== undefined && units !== undefined && each !== undefined;
  return feeStops(read, toAmount(held ?? 0n), toAmount((units ?? 0n) * (each ?? 0n)));
}
