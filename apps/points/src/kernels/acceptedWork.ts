// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import type { Award, Revision } from "./records/canonical.ts";

const reviewPath = /^\/([^/]+)\/([^/]+)\/pull\/([1-9][0-9]*)$/iu;
const reviewFragment = /^#(?:pullrequestreview-|discussion_r)[0-9]+$/u;

/** @throws {never} */
export function reviewIdentityOf(url: string, repositoryId: (ownerRepo: string) => string | undefined): string | undefined {
  const parsed = URL.parse(url);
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
  const ownerRepo = `${segments[0] ?? ""}/${segments[1] ?? ""}`.toLowerCase();
  return `${(repositoryId(ownerRepo) ?? ownerRepo).trim().toLowerCase()}/pull/${path[3] ?? ""}`;
}

/** @throws {never} */
export function latestRevisions<R extends Revision>(revisions: ReadonlyArray<R>): ReadonlyArray<R> {
  return [...new Map(revisions.map((row) => [row.award.key.trim(), row] as const)).values()];
}

/** @throws {never} */
export function reviewSuppression(latest: ReadonlyArray<Revision>, reviewIdentity: (url: string) => string | undefined): (award: Award) => boolean {
  const evaluated = new Set<string>();
  for (const { award } of latest) {
    if (award.amount <= 0 || award.category.trim().toLowerCase() !== "evaluated-contribution") continue;
    const identity = reviewIdentity(award.sourceUrl.trim());
    if (identity !== undefined) evaluated.add(`${award.actor.id.trim()}:${identity.trim().toLowerCase()}`);
  }
  return (award) => {
    if (award.category.trim().toLowerCase() !== "substantive-review") return false;
    const identity = reviewIdentity(award.sourceUrl.trim());
    return identity !== undefined && evaluated.has(`${award.actor.id.trim()}:${identity.trim().toLowerCase()}`);
  };
}

/** @throws {never} */
export function countedAwards<R extends Revision>(latest: ReadonlyArray<R>, reviewIdentity: (url: string) => string | undefined): ReadonlyArray<R> {
  const suppressed = reviewSuppression(latest, reviewIdentity);
  const groups = new Map<string, R>();
  for (const row of latest) {
    const { award, decision } = row;
    const category = award.category.trim().toLowerCase();
    if (category === "slopbot-penalty" || award.amount === 0 || suppressed(award)) continue;
    const review = category === "substantive-review";
    const assessed = decision?.sourceId.trim().toLowerCase().startsWith("value:") === true;
    const key = JSON.stringify([
      award.actor.id.trim(),
      award.projectId.trim().toLowerCase(),
      category,
      assessed ? award.occurredAt.trim().slice(0, 7) : null,
      review && !award.provisional ? reviewIdentity(award.sourceUrl.trim()) ?? award.sourceUrl.trim().split("#")[0] : award.workUnitId.trim(),
    ]);
    const prior = groups.get(key)?.award;
    if (prior === undefined || award.amount > prior.amount || (award.amount === prior.amount &&
      (award.occurredAt.trim() < prior.occurredAt.trim() || (award.occurredAt.trim() === prior.occurredAt.trim() && award.sourceId.trim() < prior.sourceId.trim())))) {
      groups.set(key, row);
    }
  }
  return [...groups.values()];
}
