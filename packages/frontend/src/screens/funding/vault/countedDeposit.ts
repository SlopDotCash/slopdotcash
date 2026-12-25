// spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { type Period, periodContaining } from "@repo/settlement/kernels/calendar";
import { cameInSince, type ReviewAnswer, reviewAnswer } from "../../../../gen/frontend__fundPool.ts";

export interface CountedFrom {
  readonly period: Period;
  readonly free: bigint;
}

/** @throws {never} */
export function reviewFor(counted: CountedFrom | undefined, liveFree: bigint | null): ReviewAnswer {
  if (counted === undefined) return "ReviewOpens";
  return reviewAnswer(counted.period, periodContaining(Math.floor(Date.now() / 1000)), toAmount(counted.free), toAmount(liveFree ?? counted.free));
}

/** @throws {never} */
export function alreadyHeld(amount: string): string {
  return `The vault already holds ${amount}. This page is catching up; nothing more to send yet.`;
}

/** @throws {RangeError} */
export function cameIn(openedCounted: bigint, openedFree: bigint, countedNow: bigint): boolean {
  return cameInSince(toAmount(openedCounted), toAmount(openedFree), toAmount(countedNow));
}
