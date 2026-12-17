// spec/fees/buybackDistribution.md, "The month's distribution places every unit once or carries it to the next month"; spec/settlement/money.md, "Every amount contains only integer limbs from zero through 999"
import type { Amount } from "../../gen/settlement__money.ts";

const DECIMAL = /^(?:0|[1-9][0-9]{0,38})$/u;

/** @throws {never} */
export function decimalAmount(text: string): Amount | undefined {
  const trimmed = text.trim();
  if (!DECIMAL.test(trimmed)) return undefined;
  const limbs: number[] = [];
  for (let end = trimmed.length; end > 0; end -= 3) limbs.push(Number(trimmed.slice(Math.max(0, end - 3), end)));
  return limbs;
}

/** @throws {never} */
export function countAmount(count: number): Amount | undefined {
  return Number.isSafeInteger(count) && count >= 0 ? decimalAmount(String(count)) : undefined;
}
