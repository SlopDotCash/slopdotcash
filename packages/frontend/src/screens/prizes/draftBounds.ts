// spec/settlement/prizePots.md, "A draft outside any bound is refused with one fixed code"
export type PrizeDraftBounds = {
  readonly title: string;
  readonly description: string;
  readonly amountMinor: bigint;
  readonly decimals: number;
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly nowSeconds: number;
  readonly ownWindow: boolean;
  readonly payoutDays: number;
  readonly minPayoutDays: number;
  readonly excludedCount: number;
};

const daySeconds = 86_400;

export function prizeDraftProblem(draft: PrizeDraftBounds): string | undefined {
  const title = draft.title.trim();
  if (title.length < 4 || title.length > 80) return "Give the prize a title of 4 to 80 characters.";
  const description = draft.description.trim();
  if (description.length < 20 || description.length > 2_000) return "Describe the prize in 20 to 2,000 characters.";
  const whole = 10n ** BigInt(draft.decimals);
  if (draft.amountMinor < 100n * whole || draft.amountMinor > 10_000_000n * whole) return "Enter an amount from 100 to 10,000,000.";
  if (draft.ownWindow) {
    if (draft.windowStart < draft.nowSeconds - daySeconds) return "The window cannot start more than a day ago.";
    if (draft.windowEnd <= draft.windowStart) return "The window must end after it starts.";
    if (draft.windowEnd - draft.windowStart > 366 * daySeconds) return "The window can last at most 366 days.";
  }
  if (!Number.isSafeInteger(draft.payoutDays) || draft.payoutDays < draft.minPayoutDays || draft.payoutDays > 90) {
    return `Payout days must be ${draft.minPayoutDays} to 90 days.`;
  }
  if (draft.excludedCount > 10) return "Name at most 10 other sponsor accounts.";
  return undefined;
}
