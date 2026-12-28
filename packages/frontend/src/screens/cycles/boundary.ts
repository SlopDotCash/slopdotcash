// spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"; spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import type { ManagedRuntime } from "effect";
import { useState } from "react";
import { snapshotStaleAfterMs } from "../../../gen/frontend__snapshotCache.ts";
import { untilTime } from "../../platform/clock.vibe";
import { useOnce } from "../security/program/hooks.ts";

const dayMillis = 86_400_000;

/** @throws {never} */
export function nextBoundary(nowMs: number, candidates: ReadonlyArray<number | undefined>): number {
  const midnight = (Math.floor(nowMs / dayMillis) + 1) * dayMillis;
  return candidates.reduce<number>((soonest, at) => (at !== undefined && at > nowMs && at < soonest ? at : soonest), midnight);
}

/** @throws {never} */
function dayExists(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/u.exec(iso);
  if (match === null) return true;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || day < 1 || day > daysInMonth) return false;
  return match[4] === undefined || (Number(match[4]) <= 23 && Number(match[5]) <= 59 && Number(match[6] ?? 0) <= 59);
}

/** @throws {never} */
export function staleFrom(generatedAt: string): number {
  return dayExists(generatedAt) ? Date.parse(generatedAt) + snapshotStaleAfterMs + 1 : Number.NaN;
}

export function useBoundaryTime<R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, candidates: ReadonlyArray<number | undefined>): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const at = nextBoundary(nowMs, candidates);
  const reached = useOnce(runtime, `boundary:${at}`, () => untilTime(at));
  if (reached.status === "done" && nowMs < at) {
    setNowMs(at);
    return at;
  }
  return nowMs;
}
