// spec/settlement/prizePots.md, "Story: Create a prize pot"

export interface PrizeAttempt {
  readonly key: string;
  readonly payload: string;
}

/** @throws {never} */
export function nextPrizeAttempt(attempt: PrizeAttempt | null, payload: string, makeKey: () => string): PrizeAttempt {
  return attempt !== null && attempt.payload === payload ? attempt : { key: makeKey(), payload };
}
