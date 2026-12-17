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
  const ownerRepo = `${segments[0] ?? ""}/${segments[1] ?? ""}`;
  return `${(repositoryId(ownerRepo) ?? ownerRepo).toLowerCase()}/pull/${path[3] ?? ""}`;
}

/** @throws {never} */
function pullUrlIdentity(url: string): string | undefined {
  const parsed = URL.parse(url);
  if (parsed === null || parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com" || parsed.username !== "" ||
    parsed.password !== "" || parsed.port !== "" || parsed.search !== "") return undefined;
  const path = reviewPath.exec(parsed.pathname);
  if (path === null) return undefined;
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
  return `${segments.join("/").toLowerCase()}/pull/${path[3] ?? ""}`;
}

/** @throws {never} */
export function latestRevisions<R extends Revision>(revisions: ReadonlyArray<R>): ReadonlyArray<R> {
  return [...new Map(revisions.map((row) => [row.award.key, row] as const)).values()];
}

/** @throws {never} */
export function reviewSuppression(latest: ReadonlyArray<Revision>, reviewIdentity: (url: string) => string | undefined): (award: Award) => boolean {
  const evaluated = new Set<string>();
  for (const { award } of latest) {
    if (award.amount <= 0 || award.category !== "evaluated-contribution") continue;
    const identity = reviewIdentity(award.sourceUrl);
    if (identity !== undefined) evaluated.add(`${award.actor.id}:${identity}`);
  }
  return (award) => {
    if (award.category !== "substantive-review") return false;
    const identity = reviewIdentity(award.sourceUrl);
    return identity !== undefined && evaluated.has(`${award.actor.id}:${identity}`);
  };
}

/** @throws {never} */
export function countedAwards<R extends Revision>(latest: ReadonlyArray<R>, reviewIdentity: (url: string) => string | undefined): ReadonlyArray<R> {
  const suppressed = reviewSuppression(latest, reviewIdentity);
  const groups = new Map<string, R>();
  for (const row of latest) {
    const { award, decision } = row;
    if (award.category === "slopbot-penalty" || award.amount === 0 || suppressed(award)) continue;
    const review = award.category === "substantive-review";
    const assessed = decision?.sourceId.startsWith("value:") === true;
    const key = JSON.stringify([
      award.actor.id,
      award.projectId,
      award.category,
      assessed ? award.occurredAt.slice(0, 7) : null,
      review && !award.provisional ? reviewIdentity(award.sourceUrl) ?? pullUrlIdentity(award.sourceUrl) ?? award.sourceUrl.split("#")[0] : award.workUnitId,
    ]);
    const prior = groups.get(key)?.award;
    if (prior === undefined || award.amount > prior.amount || (award.amount === prior.amount &&
      (award.occurredAt < prior.occurredAt || (award.occurredAt === prior.occurredAt && award.sourceId < prior.sourceId)))) {
      groups.set(key, row);
    }
  }
  return [...groups.values()];
}
