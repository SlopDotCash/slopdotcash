// spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
import type { Json, Managed, UpdateReview } from "../../setup/update/revision.ts";

export interface RewardChange {
  readonly manifest: Json;
  readonly expectedRevision: number;
  readonly monthlyAmount: string | null;
}

const rewardKeys = ["reward", "rewardAsset", "escrow"] as const;
const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/** @throws {RangeError} */
export function cycleMonth(cycle: string): string {
  return month.format(new Date(`${cycle}-01T00:00:00Z`));
}

/** @throws {never} */
export function rewardChange(managed: Managed, review: Pick<UpdateReview, "next" | "monthlyAmount">): RewardChange | undefined {
  if (!isRecord(managed.raw)) return undefined;
  const saved = managed.raw;
  const changed = rewardKeys.filter((key) => JSON.stringify(saved[key]) !== JSON.stringify(review.next[key]));
  if (changed.length === 0) return undefined;
  return { manifest: { ...saved, ...Object.fromEntries(changed.map((key) => [key, review.next[key]])) }, expectedRevision: managed.revision, monthlyAmount: review.monthlyAmount };
}
