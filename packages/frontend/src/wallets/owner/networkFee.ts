// spec/frontend/fundPool.md, "A vault creation stops before the wallet opens when the wallet cannot pay the network fee"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { feeStops } from "../../../gen/frontend__fundPool.ts";

const quantityPattern = /^0x[0-9a-fA-F]{1,64}$/u;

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
