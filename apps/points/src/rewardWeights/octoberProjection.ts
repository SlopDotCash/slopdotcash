// spec/points/rewardWeights.md, "A month's net weight is its accepted-work credit less its applied debits"; spec/settlement/octoberImport.md, "An apply run writes only under the reviewed digest, current main and the production lock"
import { githubUserIdFromNodeId } from "@repo/backend/nodeId";
import { countedAwards, latestRevisions, reviewSuppression } from "../kernels/acceptedWork.ts";
import type { Award, Journal, Revision } from "../kernels/records/canonical.ts";

interface ReviewedWeight {
  readonly githubNodeId: string;
  readonly acceptedWorkPoints: number;
}

interface AcceptedWork {
  readonly weights: ReadonlyMap<string, ReviewedWeight>;
  readonly identities: ReadonlyMap<string, string>;
  readonly winningMergedPulls: readonly Revision[];
}

const octoberThrough = "2026-11-01T00:00:00.000Z";

const canonicalCategory = (category: string): string => category.trim().toLowerCase().replaceAll(/[\s_]+/gu, "-");

export function octoberAcceptedWork(
  journal: Journal,
  projectId: string,
  from: string,
  reviewIdentity: (url: string) => string | undefined,
): AcceptedWork {
  const latest = latestRevisions(journal.revisions);
  const suppressed = reviewSuppression(latest, reviewIdentity);
  const members = new Set<string>();
  const penalties: Award[] = [];
  for (const { award, decision } of latest) {
    if (award.projectId !== projectId) continue;
    if (award.category === "slopbot-penalty") {
      if (award.amount !== 0) penalties.push(award);
      continue;
    }
    if (award.amount === 0) {
      if (decision?.sourceId.startsWith("value:") === true) members.add(award.actor.id);
      continue;
    }
    if (!suppressed(award)) members.add(award.actor.id);
  }
  const groups = countedAwards(latest, reviewIdentity).filter((row) => row.award.projectId === projectId);

  const totals = new Map<string, bigint>();
  function count(award: Award): void {
    if (canonicalCategory(award.category) === "payout-received" || award.occurredAt < from || award.occurredAt >= octoberThrough) return;
    totals.set(award.actor.id, (totals.get(award.actor.id) ?? 0n) + BigInt(award.amount));
  }
  const winningMergedPulls: Revision[] = [];
  for (const row of groups) {
    const { award } = row;
    count(award);
    if (canonicalCategory(award.category) === "merged-pull-request" && award.amount > 0 && award.occurredAt >= from && award.occurredAt < octoberThrough) {
      winningMergedPulls.push(row);
    }
  }
  for (const award of penalties) {
    if (members.has(award.actor.id)) count(award);
  }

  const identities = new Map<string, string>();
  const weights = new Map<string, ReviewedWeight>();
  for (const githubNodeId of members) {
    const actor = githubUserIdFromNodeId(githubNodeId);
    const points = totals.get(githubNodeId);
    if (actor === 0n) {
      if (points !== undefined) throw new Error("October accepted-work identity has no numeric GitHub account.");
      continue;
    }
    const githubUserId = actor.toString();
    if (identities.has(githubUserId)) throw new Error("October accepted-work identity has multiple node IDs.");
    identities.set(githubUserId, githubNodeId);
    if (points === undefined) continue;
    const acceptedWorkPoints = Number(points < 0n ? 0n : points);
    if (!Number.isSafeInteger(acceptedWorkPoints)) throw new Error("October accepted-work Points overflow.");
    weights.set(githubUserId, { githubNodeId, acceptedWorkPoints });
  }
  return { weights, identities, winningMergedPulls };
}
