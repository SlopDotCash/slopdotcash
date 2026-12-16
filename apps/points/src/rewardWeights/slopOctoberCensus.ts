import type { ArchivedOrdinarySummary } from "../corrections/reviewed/replay/archivedOrdinary.ts";
import type { Revision } from "../kernels/records/canonical.ts";

export interface OfficialMerge {
  readonly id: string;
  readonly number: number;
  readonly headSha: string;
  readonly mergedAt: string;
  readonly acceptedSha: string | null;
}

export function slopOctoberCensusText(repository: string, repositoryNodeId: string, from: string, through: string,
  observed: readonly OfficialMerge[], winning: readonly Revision[], archive?: ArchivedOrdinarySummary): string {
  const official = observed.filter((row) => row.mergedAt >= from && row.mergedAt < through)
    .sort((left, right) => left.number - right.number);
  const byId = new Map(official.map((row) => [row.id, row]));
  if (official.length === 0 || byId.size !== official.length || new Set(official.map(({ number }) => number)).size !== official.length ||
    official.some((row) => row.id.trim() === "" || !Number.isSafeInteger(row.number) || row.number < 1 ||
      !/^[a-f0-9]{40}$/u.test(row.headSha) || row.acceptedSha === null || !/^[a-f0-9]{40}$/u.test(row.acceptedSha))) {
    throw new Error("The official Slop October census is incomplete.");
  }
  for (const source of archive?.sources ?? []) {
    if (byId.has(source.id) || source.mergedAt < from || source.mergedAt >= through) {
      throw new Error("A verified archived source overlaps the live Slop October census.");
    }
    byId.set(source.id, source);
  }
  const awards = new Map<string, readonly [string, string, string, string, number, string]>();
  for (const { id, award } of winning) {
    const live = byId.get(award.sourceId);
    if (live === undefined) throw new Error("A paying Slop source requires a resolved protected archive disposition.");
    if (live.mergedAt !== award.occurredAt || award.sourceUrl !== `https://github.com/${repository}/pull/${live.number}` || awards.has(award.key)) {
      throw new Error("A paying Slop source differs from its official merge identity.");
    }
    awards.set(award.key, [award.sourceId, award.key, id, award.actor.id, award.amount, award.occurredAt]);
  }
  const paying = [...awards.values()].sort((left, right) => left[1].localeCompare(right[1]));
  return JSON.stringify({ schemaVersion: "1", kind: "slop-october-paying-source-census", repository, repositoryNodeId, from, through, official, paying,
    ...(archive === undefined ? {} : { archive }),
  });
}
