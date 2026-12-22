// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import type { Award, Revision } from "./records/canonical.ts";

const reviewPath = /^\/([^/]+)\/([^/]+)\/pull\/([1-9][0-9]*)$/iu;
const reviewFragment = /^#(?:pullrequestreview-|discussion_r)[0-9]+$/u;

const recordedText = (text: string): string => text.trim();
const recordedName = (name: string): string => name.trim().toLowerCase().replace(/[ _]/gu, "-");

/** @throws {never} */
export function reviewIdentityOf(url: string, repositoryId: (ownerRepo: string) => string | undefined): string | undefined {
  const parsed = URL.parse(recordedText(url));
  if (parsed === null || parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com" || parsed.username !== "" ||
    parsed.password !== "" || parsed.port !== "" || parsed.search !== "") return undefined;
  const path = reviewPath.exec(parsed.pathname);
  if (path === null || !reviewFragment.test(parsed.hash.toLowerCase())) return undefined;
  const segments: string[] = [];
  for (const segment of [path[1] ?? "", path[2] ?? ""]) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return undefined;
    }
    if (!/^[A-Za-z0-9._-]+$/u.test(decoded)) return undefined;
    segments.push(decoded);
  }
  const ownerRepo = `${segments[0] ?? ""}/${segments[1] ?? ""}`;
  const recordedRepo = repositoryId(ownerRepo) ?? repositoryId(ownerRepo.toLowerCase()) ?? ownerRepo;
  return `${recordedText(recordedRepo).toLowerCase()}/pull/${path[3] ?? ""}`;
}

/** @throws {never} */
export function latestRevisions<R extends Revision>(revisions: ReadonlyArray<R>): ReadonlyArray<R> {
  return [...new Map(revisions.map((row) => [recordedText(row.award.key), row] as const)).values()];
}

/** @throws {never} */
export function reviewSuppression(latest: ReadonlyArray<Revision>, reviewIdentity: (url: string) => string | undefined): (award: Award) => boolean {
  const evaluated = new Set<string>();
  for (const { award } of latest) {
    if (award.amount <= 0 || recordedName(award.category) !== "evaluated-contribution") continue;
    const identity = reviewIdentity(recordedText(award.sourceUrl));
    if (identity !== undefined) evaluated.add(`${recordedText(award.actor.id)}:${recordedText(identity)}`);
  }
  return (award) => {
    if (recordedName(award.category) !== "substantive-review") return false;
    const identity = reviewIdentity(recordedText(award.sourceUrl));
    return identity !== undefined && evaluated.has(`${recordedText(award.actor.id)}:${recordedText(identity)}`);
  };
}

/** @throws {never} */
export function countedAwards<R extends Revision>(latest: ReadonlyArray<R>, reviewIdentity: (url: string) => string | undefined): ReadonlyArray<R> {
  const suppressed = reviewSuppression(latest, reviewIdentity);
  const groups = new Map<string, R>();
  for (const row of latest) {
    const { award, decision } = row;
    const category = recordedName(award.category);
    if (category === "slopbot-penalty" || award.amount === 0 || suppressed(award)) continue;
    const review = category === "substantive-review";
    const assessed = decision !== undefined && recordedText(decision.sourceId).toLowerCase().startsWith("value:");
    const occurredAt = recordedText(award.occurredAt);
    const sourceUrl = recordedText(award.sourceUrl);
    const key = JSON.stringify([
      recordedText(award.actor.id),
      recordedName(award.projectId),
      category,
      assessed ? occurredAt.slice(0, 7) : null,
      review && !award.provisional ? reviewIdentity(sourceUrl) ?? sourceUrl.split("#")[0] : recordedText(award.workUnitId),
    ]);
    const prior = groups.get(key)?.award;
    if (prior === undefined || award.amount > prior.amount || (award.amount === prior.amount &&
      (occurredAt < recordedText(prior.occurredAt) || (occurredAt === recordedText(prior.occurredAt) && recordedText(award.sourceId) < recordedText(prior.sourceId))))) {
      groups.set(key, row);
    }
  }
  return [...groups.values()];
}
