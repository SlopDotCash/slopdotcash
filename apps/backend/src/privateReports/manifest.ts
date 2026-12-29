// spec/backend/projects.md, "A repository that takes private reports has an unlisted record, and listing it runs every creation check"
import type { Json } from "../projects/owner/revisionChanges.ts";
import { unvaultedPoolFeeBasisPoints } from "../../gen/settlement__money.ts";

export interface UnlistedRepository {
  readonly fullName: string;
  readonly githubId: string;
  readonly nodeId: string;
  readonly defaultBranch: string;
  readonly owner: { readonly login: string; readonly actorId: string; readonly nodeId: string; readonly kind: string };
}

const idLimit = 43;

/** @throws {never} */
export function unlistedIdOf(fullName: string, suffix: string): string {
  const base = fullName.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "");
  const kept = base.slice(0, idLimit - (suffix === "" ? 0 : suffix.length + 1)).replace(/-+$/u, "");
  return [kept, suffix].filter((part) => part !== "").join("-");
}

/** @throws {never} */
export function unlistedManifest(id: string, repository: UnlistedRepository, now: string): Json {
  const { fullName, owner } = repository;
  const url = `https://github.com/${fullName}`;
  return {
    schemaVersion: "1",
    id,
    slug: id,
    name: fullName,
    eyebrow: "Private reports",
    headline: `Private security reports for ${fullName}.`,
    description: `Private security reports for ${fullName}. It is not listed on Slop Cash.`,
    listingTier: "unlisted",
    status: "paused",
    steward: {
      displayName: `@${owner.login}`,
      kind: owner.kind,
      github: { actorId: owner.actorId, nodeId: owner.nodeId, login: owner.login, type: owner.kind === "individual" ? "User" : "Organization", profileUrl: `https://github.com/${owner.login}` },
      website: null,
    },
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: repository.githubId, repositoryNodeId: repository.nodeId, proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: now,
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "unknown", spdx: null, url: null, commitSha: null, fileSha256: null },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [{ id: fullName, displayName: fullName, githubUrl: url, description: `Private security reports for ${fullName}.`, integrationBranch: repository.defaultBranch }],
    skill: { id: `contribute-to-${id}`, publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: `/projects/${id}/skill.md` },
    reviewSkill: { id: `review-${id}-contributions`, sourcePath: "skills/project-reviewer-template" },
    contribution: { approvedScope: "This repository takes private security reports only." },
    security: { reportDeposit: false },
    reward: {
      kind: "monthly-pool",
      currency: "USDC",
      chain: "base",
      rewardStartAt: now,
      cycle: "calendar-month-utc",
      monthlyCapMinor: "0",
      monthlyCapDisplay: "$0",
      committedMinor: "0",
      paymentMode: "disabled",
      feeBasisPoints: unvaultedPoolFeeBasisPoints,
      unusedFunds: "rollover-without-cap-increase",
      fundingState: "pledged",
    },
    funding: { mode: "direct-noncustodial", disclosure: "This repository has no pool.", recordsPath: `funding/${id}`, addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: url, issues: `${url}/issues` },
  };
}

/** @throws {never} */
export function promotedManifest(id: string, manifest: Json): Json {
  const nested = (key: string) => {
    const value = manifest[key];
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Json : {};
  };
  return {
    ...manifest,
    id,
    slug: id,
    skill: { ...nested("skill"), id: `contribute-to-${id}`, publicPath: `/projects/${id}/skill.md` },
    reviewSkill: { ...nested("reviewSkill"), id: `review-${id}-contributions` },
    funding: { ...nested("funding"), recordsPath: `funding/${id}` },
  };
}
