// spec/backend/listing.md, "A project that is not on Slop is on no public list and its public reads answer not found"; spec/backend/listing.md, "The owner and a sponsor can still open a project that is not on Slop to fund it"
type Fields = Readonly<Record<string, unknown>>;

const closedTier = "retired";

function fieldsOf(value: unknown): Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : {};
}

function picked(source: Fields, names: ReadonlyArray<string>): Fields {
  return Object.fromEntries(names.flatMap((name) => (source[name] === undefined ? [] : [[name, source[name]]])));
}

function repositoriesOf(manifest: Fields): ReadonlyArray<Fields> {
  const listed = Array.isArray(manifest.repositories) ? manifest.repositories : [];
  return listed.map((entry) => ({ ...picked(fieldsOf(entry), ["id", "aliases", "displayName", "githubUrl", "integrationBranch", "githubId", "nodeId", "countsFrom"]), description: "" }));
}

function monthsBetween(from: string, until: string): ReadonlyArray<string> {
  const months: string[] = [];
  let month = /^\d{4}-(?:0[1-9]|1[0-2])$/u.test(from) ? from : until;
  while (month < until) {
    months.push(month);
    const next = new Date(`${month}-01T00:00:00.000Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    month = next.toISOString().slice(0, 7);
  }
  return months;
}

function pastCaps(reward: Fields, month: string): ReadonlyArray<Fields> {
  const recorded = Array.isArray(reward.cycleCaps) ? reward.cycleCaps.map(fieldsOf) : [];
  const starts = typeof reward.rewardStartAt === "string" ? reward.rewardStartAt.slice(0, 7) : month;
  return monthsBetween(starts, month).map((cycleId) => ({ cycleId, monthlyCapMinor: recorded.find((cap) => cap.cycleId === cycleId)?.monthlyCapMinor ?? reward.monthlyCapMinor ?? "0" }));
}

/** @throws {never} */
export function historyRecord(manifest: unknown, month: string): Fields {
  const project = fieldsOf(manifest);
  const reward = fieldsOf(project.reward);
  const escrow = fieldsOf(project.escrow);
  const sourcePath = fieldsOf(project.skill).sourcePath;
  return {
    ...picked(project, ["id", "slug", "name", "rewardAsset"]),
    status: "paused",
    listingTier: closedTier,
    authority: picked(fieldsOf(project.authority), ["repositoryId", "repositoryNodeId"]),
    repositories: repositoriesOf(project),
    skill: { sourcePath: typeof sourcePath === "string" ? sourcePath : "" },
    ...(project.escrow === undefined ? {} : { escrow: { ...picked(escrow, ["effectiveCycle", "chain"]), deployments: [] } }),
    reward: {
      ...picked(reward, ["kind", "currency", "chain", "rewardStartAt", "feeBasisPoints", "fundingState", "payoutExclusions", "externalOpportunity", "maintainerShare", "maintainerShareHistory"]),
      committedMinor: "0",
      monthlyCapMinor: "0",
      monthlyCapDisplay: "",
      cycleCaps: pastCaps(reward, month),
    },
  };
}

/** @throws {never} */
export function ordinaryVaults(manifest: unknown): number {
  const { deployments } = fieldsOf(fieldsOf(manifest).escrow);
  return Array.isArray(deployments) ? deployments.filter((deployment) => fieldsOf(deployment).kind !== "prize").length : 0;
}

/** @throws {never} */
export function depositRecord(manifest: unknown): Fields {
  const project = fieldsOf(manifest);
  const links = fieldsOf(project.links);
  return {
    ...picked(project, ["id", "slug", "name", "status", "rewardAsset", "escrow"]),
    headline: "",
    description: "",
    listingTier: "community",
    links: { repository: links.repository ?? "" },
    steward: { displayName: "", github: { profileUrl: "" } },
    repositories: repositoriesOf(project),
    reward: picked(fieldsOf(project.reward), ["kind", "currency", "chain", "asset", "monthlyCapMinor", "monthlyCapDisplay", "cycleCaps", "rewardStartAt"]),
  };
}
