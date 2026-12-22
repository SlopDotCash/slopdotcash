// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { Result, Schema } from "effect";
import { monthShareOf } from "../../gen/backend__projects.ts";
import { type ShareShown, shareShown } from "../../gen/frontend__views.ts";
import type { RegistryProject } from "../reads/registry.vibe";

export interface MaintainerShareLines {
  readonly notice: string;
  readonly card: string;
}

const SharedPool = Schema.Struct({
  reward: Schema.Struct({
    kind: Schema.Literals(["monthly-pool"]),
    monthlyCapMinor: Schema.String,
    cycleCaps: Schema.optional(Schema.Array(Schema.Struct({ cycleId: Schema.String, monthlyCapMinor: Schema.String }))),
    maintainerShare: Schema.optional(Schema.Number),
    maintainerShareHistory: Schema.optional(Schema.Array(Schema.Struct({ throughCycle: Schema.String, basisPoints: Schema.Number }))),
  }),
});

const decodePool = Schema.decodeUnknownResult(SharedPool);

function recordedWord(value: unknown): unknown {
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

function recordedText(value: unknown): unknown {
  return typeof value === "string" ? value.trim() : value;
}

function recordedProject(project: RegistryProject): unknown {
  const raw = project as unknown as Record<string, unknown>;
  const reward = raw.reward;
  if (typeof reward !== "object" || reward === null) return project;
  const recorded = reward as Record<string, unknown>;
  const cycleCaps = Array.isArray(recorded.cycleCaps)
    ? recorded.cycleCaps.map((cap) =>
        typeof cap === "object" && cap !== null
          ? { ...(cap as Record<string, unknown>), cycleId: recordedText((cap as Record<string, unknown>).cycleId), monthlyCapMinor: recordedText((cap as Record<string, unknown>).monthlyCapMinor) }
          : cap,
      )
    : recorded.cycleCaps;
  const history = Array.isArray(recorded.maintainerShareHistory)
    ? recorded.maintainerShareHistory.map((entry) =>
        typeof entry === "object" && entry !== null
          ? { ...(entry as Record<string, unknown>), throughCycle: recordedText((entry as Record<string, unknown>).throughCycle) }
          : entry,
      )
    : recorded.maintainerShareHistory;
  return {
    ...raw,
    reward: { ...recorded, kind: recordedWord(recorded.kind), monthlyCapMinor: recordedText(recorded.monthlyCapMinor), cycleCaps, maintainerShareHistory: history },
  };
}
const monthName = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });
const deciders = "split among the maintainers who merge or close outside pull requests";

/** @throws {never} */
function shareText(basisPoints: number): string {
  return basisPoints > 0 ? `${basisPoints / 100}%` : "none";
}

/** @throws {never} */
function periodName(period: number): string {
  return monthName.format(new Date(Date.UTC(Math.trunc(period / 100), (period % 100) - 1, 1)));
}

/** @throws {RangeError} */
export function publishedShare(project: RegistryProject, now: Date): ShareShown {
  const decoded = decodePool(recordedProject(project));
  const month = now.toISOString().slice(0, 7);
  const period = parsePeriod(month);
  if (period === undefined) return { tag: "NoShare" };
  const reward = Result.isSuccess(decoded) ? decoded.success.reward : undefined;
  const setting = reward?.maintainerShare ?? 0;
  const history = (reward?.maintainerShareHistory ?? []).flatMap((entry) => {
    const throughMonth = parsePeriod(entry.throughCycle);
    return throughMonth === undefined ? [] : [{ throughMonth, basisPoints: entry.basisPoints }];
  });
  const thisMonth = monthShareOf(history, setting, period);
  const capText = reward?.cycleCaps?.find((cap) => cap.cycleId === month)?.monthlyCapMinor ?? reward?.monthlyCapMinor;
  const amount = capText === undefined ? undefined : parseBaseUnits(capText);
  return shareShown(reward !== undefined, amount !== undefined && amount > 0n, thisMonth, setting, period);
}

/** @throws {RangeError} */
export function maintainerShareLines(project: RegistryProject, now: Date): MaintainerShareLines | null {
  const shown = publishedShare(project, now);
  switch (shown.tag) {
    case "NoShare":
      return null;
    case "SameShare":
      return { notice: `Maintainer share: ${shareText(shown.basisPoints)} of the monthly amount, ${deciders}.`, card: `Maintainer share ${shareText(shown.basisPoints)}` };
    case "ChangingShare": {
      const from = periodName(shown.fromPeriod);
      return {
        notice: `Maintainer share: ${shareText(shown.thisMonth)} of the monthly amount this month, ${shareText(shown.fromNext)} from ${from}, ${deciders}.`,
        card: `Maintainer share ${shareText(shown.fromNext)} from ${from}`,
      };
    }
    default: {
      const _exhaustive: never = shown;
      return _exhaustive;
    }
  }
}
