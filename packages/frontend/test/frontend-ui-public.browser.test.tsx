// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { slopFeeBase, submissionFeeItem } from "@repo/backend/client";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { reportDepositItem } from "@repo/security/client";
import { Effect, Exit, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { type Hex, decodeFunctionData, encodeAbiParameters, encodeFunctionData, pad, parseAbi, toEventSelector } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { overLimitNotice } from "../gen/backend__backlogRule.ts";
import { pausedNotice } from "../gen/backend__intakeCap.ts";
import { wantedLabelName } from "../gen/backend__mergeActivity.ts";
import { noRankedContributorsText, promiseNoticeText, unlistedShareText } from "../gen/frontend__projections.ts";
import { contributorPullSearchUrl, leaderboardMethodology, paymentReviewBasisOmittedReason, paymentReviewPolicy, paymentReviewPolicyAt, type RegisteredRepository, ruleVersion, schemaVersion, scoreWindowDays, verificationWindowDays } from "@repo/points/client";
import { formatDateTime } from "../src/app/format.ts";
import { formatRewardMinor } from "../src/kernels/assetText.ts";
import { loginPath } from "../src/platform/environment.ts";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { pointsText } from "../src/screens/cycles/labels.ts";
import { STANDING_DEPOSIT_API, STANDING_DEPOSIT_CONTRACT, loadStandingDeposit, standingDepositItem } from "../src/flows/account/standingDeposit.vibe";
import { FeeSetup, type FeePay, type PayAddress, openPayPage, standingTerms } from "../src/screens/fee/payFlow.vibe";
import { formatMonth } from "../src/screens/projects/summary.ts";
import { editStore } from "../src/screens/setup/update/editStore.ts";
import { WalletChoice, walletChoiceServices } from "../src/wallets/core/discovery.vibe";
import { sessionSlots } from "../src/wallets/core/slots.ts";
import { depositedKey, feeDepositKey, publishedSolanaTerms, publishedSolanaWay, publishedTerms } from "../src/wallets/fee/feeCalls.ts";
import type { LeaderboardTransport, PublishedActor, Target } from "./support/ui/protocol.ts";
import { accessible, at, named, shown, signIn, site } from "./support/ui/browser.ts";

const journeyMs = 30_000;
const copied = { text: "Copied", exact: true } satisfies Target;
const copyFailed = { text: "Copy failed. Select and copy the text." } satisfies Target;
const prompt = named("group", "Agent prompt");
const projects = named("region", "Projects");
const contributorHeading = named("heading", "MAKE MONEY SHIPPING OPEN SOURCE.", { level: 1 });
const maintainerHeading = named("heading", "SHIP FASTER. WITH CONTRIBUTORS.", { level: 1 });
const missingSnapshots = ["^404 GET /data/", "^console Failed to load resource: the server responded with a status of 404"];

const heading = (name: string) => named("heading", name, { level: 1 });

const steward = { id: 1401, login: "octo-lin" } as const;

interface Listed {
  readonly id: string;
  readonly tier: "community" | "featured";
  readonly repositoryId: number;
  readonly description?: string;
  readonly reward?: Readonly<Record<string, unknown>>;
  readonly slopbot?: Readonly<Record<string, unknown>>;
  readonly repositories?: ReadonlyArray<string | { readonly id: string; readonly path: string }>;
}

const nameOf = (project: Listed) => `Project ${project.id}`;

const pool = (id: string, repositoryNumber: number, monthlyCapMinor: string, monthlyCapDisplay: string, more: Omit<Listed, "id" | "tier" | "repositoryId"> & { readonly tier?: Listed["tier"] } = {}): Listed => ({
  id,
  tier: "community",
  repositoryId: repositoryNumber,
  ...more,
  reward: { monthlyCapMinor, monthlyCapDisplay, ...more.reward },
});

const listed: ReadonlyArray<Listed> = [
  pool("j4-alpha", 1411, "50000000", "$50"),
  pool("j4-beta", 1412, "50000000", "$50"),
  pool("j4-zeta", 1413, "50000000", "$50", { tier: "featured" }),
];
const unpaid: Listed = { id: "j4-gamma", tier: "community", repositoryId: 1414 };
const unvaulted = pool("j4-delta", 1415, "50000000", "$50");
const emptyVault = pool("j4-epsilon", 1416, "50000000", "$50");

function manifestOf(project: Listed) {
  const repository = `${steward.login}/${project.id}`;
  return {
    schemaVersion: "1",
    id: project.id,
    slug: project.id,
    name: nameOf(project),
    eyebrow: "Open-source project",
    headline: "Reproducible build tooling.",
    description: project.description ?? "Build and maintain reproducible build tooling.",
    listingTier: project.tier,
    status: "active",
    steward: { displayName: steward.login, kind: "individual", github: { actorId: String(steward.id), nodeId: `U_${steward.login}`, login: steward.login, type: "User", profileUrl: `https://github.com/${steward.login}` }, website: null },
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: String(project.repositoryId), repositoryNodeId: `R_${project.repositoryId}`, proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/${repository}/blob/main/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: (project.repositories ?? [repository]).map((listed) => {
      const { id, path } = typeof listed === "string" ? { id: listed, path: listed } : listed;
      return { id, displayName: path, githubUrl: `https://github.com/${path}`, description: "Build tooling.", integrationBranch: "main" };
    }),
    skill: { id: `contribute-to-${project.id}`, publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: `/projects/${project.id}/skill.md` },
    reviewSkill: { id: `review-${project.id}-contributions`, sourcePath: "skills/project-reviewer-template" },
    reward: { kind: "monthly-pool", currency: "USDC", chain: "ethereum", rewardStartAt: "2026-11-01T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "0", monthlyCapDisplay: "$0", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 100, unusedFunds: "rollover-without-cap-increase", fundingState: "pledged", ...project.reward },
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet.", recordsPath: `funding/${project.id}`, addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: `https://github.com/${repository}`, issues: `https://github.com/${repository}/issues` },
    ...(project.slopbot === undefined ? {} : { slopbot: project.slopbot }),
  };
}

async function list(project: Listed) {
  const text = JSON.stringify(manifestOf(project));
  const digest = await Effect.runPromise(Effect.provide(sha256Hex(text), webCrypto));
  const now = new Date().toISOString();
  await site.sql("INSERT OR REPLACE INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,actor_github_id,actor_github_login,created_at) VALUES(?,1,?,?,'Revision 1',?,?,?)", project.id, text, digest, String(steward.id), steward.login, now);
  await site.sql("INSERT OR REPLACE INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'active',1,?,?,?,?)", project.id, text, digest, now, now);
  for (const listed of project.repositories ?? [`${steward.login}/${project.id}`]) await site.sql("INSERT OR REPLACE INTO project_repositories(repository_key,project_id) VALUES(?,?)", (typeof listed === "string" ? listed : listed.path).toLowerCase(), project.id);
}

async function vaulted(project: Listed) {
  const deployed = await site.vault({ projectId: project.id });
  const now = new Date().toISOString();
  const period = now.slice(0, 7);
  const free = "600000000";
  await site.sql("UPDATE vault_snapshots SET total_deposited = ?, free_balance = ?, observed_at = ? WHERE project_id = ?", free, free, now, project.id);
  await site.sql(
    "INSERT OR IGNORE INTO vault_month_starts(project_id,network,vault,period,free_balance,total_gross_withdrawn,block_number,block_time,observed_at) VALUES(?,'base-mainnet',?,?,?,'0','1',?,?)",
    project.id,
    deployed.vault,
    period,
    free,
    `${period}-01T00:10:00.000Z`,
    now,
  );
}

async function textOf(target: Target) {
  return (await site.read(target)).text;
}

async function opened(path: string, title: string) {
  expect((await site.open(path)).status).toBe(200);
  await shown(heading(title)).toMatchObject({ visible: true });
  await at(path);
}

const readingHeight = 560;
const paymentStages = named("heading", "Payment stages", { level: 2 });
const headerClearance = 96;

async function paymentsTop() {
  return (await site.box(paymentStages))?.top ?? Number.POSITIVE_INFINITY;
}

async function scrollSettled() {
  let previous = Number.NaN;
  let steady = 0;
  await expect
    .poll(async () => {
      const current = await site.scrollY();
      steady = current === previous ? steady + 1 : 0;
      previous = current;
      return steady;
    }, { timeout: journeyMs })
    .toBeGreaterThanOrEqual(3);
  return previous;
}

async function openPayments() {
  await site.view(1280, readingHeight, false);
  await opened("/how-it-works", "How Slop works");
  await site.click(named("link", "monthly cutoff"));
  await at("/how-it-works#payments");
  await expect.poll(async () => Math.abs((await paymentsTop()) - headerClearance), { timeout: journeyMs }).toBeLessThan(1);
}

async function copyOutcome(): Promise<"Ready" | "Copied" | "CopyFailed"> {
  if ((await site.read(copied)).count > 0) return "Copied";
  if ((await site.read(copyFailed)).count > 0) return "CopyFailed";
  return "Ready";
}

beforeEach(async () => {
  await site.start();
  await site.allow(...missingSnapshots);
});

afterEach(async () => {
  expect(await site.popups()).toBe(0);
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

// spec/frontend/navigation.md, "Story: Open every product route at its existing address"; spec/app/index.md, "Story: Open a page by its address"
describe("Open every product route at its existing address", () => {
  // spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"; spec/app/index.md, "Every opening shows a page"; spec/frontend/projections.md, "Interface capability requirements survive responsive and accessibility modes"
  it("each public address opens its one page with one main", async () => {
    await site.allow("^404 GET /api/v1/prizes/pz_1$");
    const pages: ReadonlyArray<readonly [string, string]> = [
      ["/how-it-works", "How Slop works"],
      ["/sponsors", "Fund a project"],
      ["/cycles", "Payment cycles"],
      ["/points", "Contributors"],
      ["/login", "Log in"],
      ["/referrals", "Project referral program"],
      ["/prizes", "Prizes for open-source work"],
      ["/prizes/new", "Start a prize"],
      ["/prizes/pz_1", "Prize"],
    ];
    for (const [path, title] of pages) {
      await opened(path, title);
      await accessible();
      await shown(named("link", "Sloperator")).toMatchObject({ visible: true, href: "https://app.slop.cash/" });
      // spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
      if (path === "/referrals") await shown({ text: "Payouts from a treasury-funded pool" }).toMatchObject({ visible: true });
    }
    expect((await site.open("/")).status).toBe(200);
    await shown(contributorHeading).toMatchObject({ visible: true });
    await accessible();
  });

  // spec/backend/evaluationOptIn.md, "A project accepts evaluation runs only after its owner saved Yes"; spec/contributor/evaluationRun.md, "The public evaluation feed lists every author-opened pull request on a marked run"; spec/contributor/evaluationRun.md, "The proving-ground page counts each project's evaluation pull requests as merged, rejected or open"; spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
  it("proving ground publishes opted-in projects, repositories, sample sizes, merge decisions and review-fund payment terms", async () => {
    await list(pool("pg-alpha", 1491, "50000000", "$50", {
      slopbot: { evaluationRuns: true },
      repositories: [`${steward.login}/pg-alpha`, `${steward.login}/pg-alpha-sdk`],
    }));
    await list(pool("pg-beta", 1492, "50000000", "$50", { slopbot: { evaluationRuns: false } }));
    const now = new Date().toISOString();
    await site.sql(
      "INSERT INTO review_funds(id,project_id,sponsor_name,network,chain,vault,asset_address,asset_decimals,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
      "rf-pilot",
      "pg-alpha",
      "Eval Lab",
      "base-mainnet",
      "base",
      "0x1111111111111111111111111111111111111111",
      "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      6,
      String(steward.id),
      now,
    );
    await site.sql(
      "INSERT INTO review_fund_terms(fund_id,sequence,fee_per_decision_base,maintainer_cap_base,monthly_budget_base,effective_from_period,actor_id,created_at) VALUES(?,?,?,?,?,?,?,?)",
      "rf-pilot",
      1,
      "25000000",
      "500000000",
      "2000000000",
      "2026-12",
      String(steward.id),
      now,
    );
    await site.sql(
      "INSERT INTO trace_runs (id, client_run_id, github_user_id, github_login, project_id, repository, project_policy_revision, provider, model, client, client_version, state, trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version) VALUES ('srv_pg', 'run_pg', '77', 'lab-agent', 'pg-alpha', ?, '1', 'anthropic', 'claude-opus-4-1', 'claude-code', '1', 'awaiting_trace', NULL, ?, NULL, 'key-pg', NULL)",
      `${steward.login}/pg-alpha`,
      now,
    );
    await site.sql("INSERT INTO evaluation_runs (run_id, github_user_id, project_id, project_revision, created_at) VALUES ('srv_pg', '77', 'pg-alpha', 1, ?)", now);
    for (const [node, outcome, commit] of [["PR_pg1", "merged", "a".repeat(40)], ["PR_pg2", "merged", "b".repeat(40)], ["PR_pg3", "merged", "c".repeat(40)], ["PR_pg4", "closed", null], ["PR_pg5", "closed", null], ["PR_pg6", null, null]] as const) {
      await site.sql("INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) VALUES (?, 'srv_pg', '77', 'pull_request_opened', ?, 'agent', ?, NULL, NULL, ?, ?)", `event-${node}`, now, node, now, `event-key-${node}`);
      if (outcome !== null) await site.sql("INSERT INTO trace_pull_request_outcomes (run_id, github_user_id, pull_request_node_id, outcome, occurred_at, merge_commit_sha, delivery_id, recorded_at) VALUES ('srv_pg', '77', ?, ?, ?, ?, ?, ?)", node, outcome, now, commit, `delivery-${node}`, now);
    }
    await opened("/proving-ground", "Proving ground");
    await shown(named("region", "Opted-in projects")).toMatchObject({ text: expect.stringMatching(/Evaluation PRs\s*Merged\s*Rejected\s*Open\s*Runs[\s\S]*from 2026-12\)\s*6\s*3\s*2\s*1\s*1(?!\d)/u) as unknown });
    await shown({ text: "reported its pull requests; these counts do not check their repository or timing" }).toMatchObject({ visible: true });
    await shown(named("link", "Project pg-alpha")).toMatchObject({ visible: true, href: "/projects/pg-alpha" });
    expect((await site.read(named("link", "Project pg-beta"))).count).toBe(0);
    await shown({ text: `${steward.login}/pg-alpha, ${steward.login}/pg-alpha-sdk` }).toMatchObject({ visible: true });
    await shown({ text: "25 USDC/decision" }).toMatchObject({ visible: true });
    await shown({ text: "Eval Lab" }).toMatchObject({ visible: true });
    await accessible();
  });

  // spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"; spec/frontend/navigation.md, "Navigation gates private destinations on a signed-in account"
  it("a signed-out private destination keeps its address", async () => {
    const privatePages: ReadonlyArray<readonly [string, string, string | undefined]> = [
      ["/account", "Settings", undefined],
      ["/inbox", "Inbox", undefined],
      ["/admin?section=security", "Admin", undefined],
      ["/vetting-evidence", "Private vetting evidence", undefined],
      ["/security", "Security cases", "Sign in to see your security cases."],
      ["/projects/slop/manage", "Manage project", "Maintainers only"],
    ];
    for (const [path, title, purpose] of privatePages) {
      await opened(path, title);
      await shown(named("link", "Sign in with GitHub")).toMatchObject({ visible: true, href: loginPath(path) });
      if (purpose !== undefined) await shown({ text: purpose }).toMatchObject({ visible: true });
      if (path === "/security") {
        await shown(named("heading", "Report a security vulnerability privately", { level: 2 })).toMatchObject({ visible: true });
        await shown({ text: "Never put one in a public issue or pull request." }).toMatchObject({ visible: true });
        await shown(named("link", "get private security reporting for your repo")).toMatchObject({ visible: true, href: "/secure-your-repo" });
      }
    }
    const privateReads = (await site.sent()).filter((sent) => /^\/api\/v1\/(payments|admin|points\/me)/u.test(sent.path));
    expect(privateReads).toEqual([]);
  });

  // spec/app/index.md, "An old address opens the page that replaced it"; spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
  it("an old address opens the page that replaced it and", async () => {
    await site.allow("^404 GET /api/v1/projects/nobody$", "^404 GET /api/v1/projects/nobody/");
    expect((await site.open("/wallet")).status).toBe(200);
    await at("/account#wallets");
    await shown(heading("Settings")).toMatchObject({ visible: true });
    await shown(named("link", "Sign in with GitHub")).toMatchObject({ href: loginPath("/account#wallets") });

    await site.open("/verification");
    await at("/how-it-works");
    await shown(heading("How Slop works")).toMatchObject({ visible: true });

    await site.open("/projects");
    await at("/#projects");
    await shown(projects).toMatchObject({ visible: true });

    await site.open("/projects/nobody/funding?x=1#monthly-awards");
    await at("/projects/nobody?x=1#monthly-awards");
    await shown(heading("Project not found")).toMatchObject({ visible: true });

    await site.open("/projects/nobody/awards");
    await at("/projects/nobody#monthly-awards");
    await shown(heading("Project not found")).toMatchObject({ visible: true });
    expect((await site.layout()).mains).toBe(1);
  });

  // spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
  it("a fragment link aligns its section to the top, a", async () => {
    await openPayments();

    const aligned = await scrollSettled();
    await site.wheel(0, -300);
    await expect.poll(() => site.scrollY(), { timeout: journeyMs }).toBeLessThan(aligned);
    const reading = await scrollSettled();
    expect(await paymentsTop()).toBeGreaterThan(headerClearance + 100);
    expect(await site.scrollY()).toBe(reading);
    await at("/how-it-works#payments");

    expect((await site.open("/how-it-works#payments")).status).toBe(200);
    await expect.poll(async () => Math.abs((await paymentsTop()) - headerClearance), { timeout: journeyMs }).toBeLessThan(1);
    await accessible();
  });

  for (const late of [false, true])
    // spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
    it("Back and Forward restore the fragment reading", async () => {
      const sessionRead = "/api/v1/project-session";
      const sessionReads = async () => (await site.sent()).filter((sent) => sent.method === "GET" && sent.path === sessionRead).length;
      const near = (position: number) => async () => Math.abs((await site.scrollY()) - position);
      await site.allow("^failed GET /\\S+ net::ERR_ABORTED$");
      await openPayments();
      await scrollSettled();

      const fromBottom = async () => Math.abs((await site.scrollY()) - (await site.scrollEnd()));
      while ((await fromBottom()) >= 2) {
        const before = await site.scrollY();
        await site.wheel(0, Math.min(readingHeight, await fromBottom()));
        await expect.poll(() => site.scrollY(), { timeout: journeyMs }).not.toBe(before);
        await scrollSettled();
      }
      const destination = named("link", "Payouts", { within: { text: "Authorize on the award in" } });
      await site.reveal(destination);
      const reading = await scrollSettled();
      expect(await paymentsTop()).toBeLessThan(-100);
      await site.stamp("retained");

      const asked = await sessionReads();
      if (late) await site.hold("GET", sessionRead);
      await site.click(destination);
      await at("/earnings");
      if (late) await expect.poll(sessionReads, { timeout: journeyMs }).toBeGreaterThan(asked);
      await site.back();
      await site.release("GET", sessionRead);
      await at("/how-it-works#payments");
      await shown(paymentStages).toMatchObject({ count: 1 });
      await expect.poll(near(reading), { timeout: journeyMs }).toBeLessThan(2);
      expect(Math.abs((await scrollSettled()) - reading)).toBeLessThan(2);
      expect(await site.stamped()).toBe("retained");

      await site.wheel(0, -120);
      await expect.poll(() => site.scrollY(), { timeout: journeyMs }).not.toBe(reading);
      const continued = await scrollSettled();
      await site.back();
      await at("/how-it-works");
      await site.forward();
      await at("/how-it-works#payments");
      await shown(paymentStages).toMatchObject({ count: 1 });
      await expect.poll(near(continued), { timeout: journeyMs }).toBeLessThan(2);
      expect(Math.abs((await scrollSettled()) - continued)).toBeLessThan(2);
      await accessible();
    });

  // spec/app/index.md, "Each address names exactly one route kind, and an address that names none is unknown"
  it("an address that names no route kind, or does not", async () => {
    await site.allow("^404 GET /nope$");
    expect((await site.open("/nope")).status).toBe(404);
    await shown(heading("Page not found")).toMatchObject({ visible: true });
    await shown(named("link", "See open projects")).toMatchObject({ href: "/" });

    expect((await site.open("/contributors/%E0%A4%A")).status).toBe(200);
    await shown(heading("Page not found")).toMatchObject({ visible: true });
    await at("/contributors/%E0%A4%A");
    expect((await site.layout()).mains).toBe(1);
  });
});

// spec/frontend/presentation.md, "Story: Start contribution or private reporting when discovery is unavailable"; spec/frontend/requests.md, "Story: Read current data without losing the last good result"
describe("Start contribution or private reporting when", () => {
  // spec/frontend/presentation.md, "Home keeps distinct contribution and report entry points and generic agent setup"; spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
  it("while the registry read is stalled Home keeps its", async () => {
    await site.hold("GET", "/api/v1/projects");
    expect((await site.open("/")).status).toBe(200);
    await shown(contributorHeading).toMatchObject({ visible: true });
    await shown(prompt).toMatchObject({ visible: true, text: "Read https://slop.cash/contribute/SKILL.md and follow it." });
    await shown({ text: "Loading", exact: true, within: projects }).toMatchObject({ count: 0 });
    await shown(named("status", "Loading projects")).toMatchObject({ count: 1 });
    await shown(named("status", "Loading security bounties")).toMatchObject({ count: 1 });
    await shown({ text: "No projects yet." }).toMatchObject({ count: 0 });

    await site.release("GET", "/api/v1/projects");
    await shown({ text: "No projects yet.", within: projects }).toMatchObject({ visible: true });
    await shown({ text: "Loading", exact: true, within: projects }).toMatchObject({ count: 0 });
    await shown(named("link", "Add a project", { within: projects })).toMatchObject({ href: "/projects/new" });
  });
});

// spec/frontend/poolListing.md, "Story: Pick a project from the Featured and Community sections"
describe("Pick a project from the Featured and Community", () => {
  // spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"; spec/frontend/poolListing.md, "Each home section orders stablecoin pools by shown monthly amount, then token pools, external prizes and points only, and breaks ties by Featured then registry order"; spec/frontend/poolListing.md, "A monthly pool is listed only in a month its vaults fund, and a funding read that cannot be used lists it on its amount"; spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"; spec/frontend/projections.md, "Listings tag a positive current amount as Vaulted, Promised or Configured, and say when it is not vaulted"; spec/frontend/projections.md, "An owner's honor-system promise shows this month's amount as promised, never as vault-backed"
  it("every listed project is one card in its own tier", async () => {
    for (const project of [...listed, unpaid, unvaulted, emptyVault]) await list(project);
    for (const project of listed) await vaulted(project);
    await site.vault({ projectId: emptyVault.id });
    expect((await site.open("/")).status).toBe(200);
    const featured = named("region", "Featured", { within: projects });
    const community = named("region", "Community", { within: projects });
    await shown(featured).toMatchObject({ visible: true });
    await shown(community).toMatchObject({ visible: true });

    for (const project of listed) {
      const card = named("link", nameOf(project), { exact: false, within: project.tier === "featured" ? featured : community });
      await shown(card).toMatchObject({ count: 1, visible: true, href: `/projects/${project.id}` });
      const text = await textOf(card);
      expect(["$50", "Vaulted", "Configured", "Not vaulted", "Points only", "Promised"].filter((part) => text.includes(part))).toEqual(["$50", "Vaulted"]);
      await shown(named("link", nameOf(project), { exact: false, within: project.tier === "featured" ? community : featured })).toMatchObject({ count: 0 });
    }

    const grid = await textOf(projects);
    expect(grid.indexOf("Featured")).toBeLessThan(grid.indexOf("Community"));
    const communityText = await textOf(community);
    expect(communityText.indexOf(nameOf(listed[0]))).toBeLessThan(communityText.indexOf(nameOf(listed[1])));
    await shown({ text: "Promised", within: projects }).toMatchObject({ count: 0 });
    await shown({ text: "Points only", within: projects }).toMatchObject({ count: 0 });
    for (const project of [unpaid, unvaulted, emptyVault]) await shown(named("link", nameOf(project), { exact: false, within: projects })).toMatchObject({ count: 0 });

    const fundedView = named("radio", "Funded", { within: projects });
    const allView = named("radio", "All projects", { within: projects });
    await shown(fundedView).toMatchObject({ visible: true, checked: true });
    const control = { label: "Choose which projects to list", within: projects };
    for (const width of [320, 1280]) {
      await site.view(width, 900, true);
      await site.reveal(control);
      const title = await site.box(named("heading", "Community", { within: community }));
      expect(await site.box(control)).toEqual({ top: title?.top, bottom: title?.bottom, right: (await site.box(projects))?.right });
    }
    await site.click(allView);
    await at("/?projects=all");
    await shown(allView).toMatchObject({ checked: true, focused: true });
    for (const project of [unpaid, unvaulted, emptyVault]) {
      const fundable = project === emptyVault;
      const card = named("link", nameOf(project), { exact: false, within: community });
      await shown(card).toMatchObject({ count: 1, visible: true, href: `/projects/${project.id}${fundable ? "#funding" : ""}` });
      const text = await textOf(card);
      expect(["No pool this month", "Unfunded", "Fund this project", "$50", "Vaulted", "Configured", "Not vaulted", "Points only", "Maintainer share"].filter((part) => text.includes(part))).toEqual(["No pool this month", "Unfunded", ...(fundable ? ["Fund this project"] : [])]);
    }
    for (const project of listed) await shown(named("link", nameOf(project), { exact: false, within: projects })).toMatchObject({ count: 1, href: `/projects/${project.id}` });
    const everyRow = await textOf(community);
    for (const project of [unpaid, unvaulted, emptyVault]) expect(everyRow.indexOf(nameOf(listed[1]))).toBeLessThan(everyRow.indexOf(nameOf(project)));

    expect((await site.open("/?projects=all")).status).toBe(200);
    await shown(allView).toMatchObject({ visible: true, checked: true });
    await shown(named("link", nameOf(unvaulted), { exact: false, within: community })).toMatchObject({ count: 1, visible: true });
    await site.click(fundedView);
    await at("/");
    await shown(fundedView).toMatchObject({ checked: true });
    await shown(named("link", nameOf(unvaulted), { exact: false, within: projects })).toMatchObject({ count: 0 });
    await shown(named("link", nameOf(listed[0]), { exact: false, within: community })).toMatchObject({ count: 1, visible: true });

    const funds = named("region", "Funds and awards");
    await site.click(allView);
    await at("/?projects=all");
    await site.click(named("link", nameOf(emptyVault), { exact: false, within: community }));
    await at(`/projects/${emptyVault.id}#funding`);
    await shown(named("button", "Fund this project", { within: named("region", "Project escrow", { within: funds }) })).toMatchObject({ visible: true });

    await site.back();
    await at("/?projects=all");
    await site.click(named("link", nameOf(unvaulted), { exact: false, within: community }));
    await at(`/projects/${unvaulted.id}`);
    await shown(heading(nameOf(unvaulted))).toMatchObject({ visible: true });
    await shown(funds).toMatchObject({ count: 0 });
  });

  // spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"
  it("keeps the switch available when only All projects has Community rows", async () => {
    await list(unpaid);
    await site.open("/");
    const community = named("region", "Community", { within: projects });
    await shown({ text: "No funded projects this month.", within: projects }).toMatchObject({ visible: true });
    await shown(community).toMatchObject({ count: 0 });
    await site.click(named("radio", "All projects", { within: projects }));
    await shown(named("link", nameOf(unpaid), { exact: false, within: community })).toMatchObject({ visible: true });
    const funded = named("radio", "Funded", { within: projects });
    await site.press("ArrowLeft");
    await shown(funded).toMatchObject({ focused: true });
    await site.press("Space");
    await shown(funded).toMatchObject({ focused: true, checked: true });
    await shown(community).toMatchObject({ count: 0 });
  });

  // spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"; spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"
  it("choosing a view keeps the reading position", async () => {
    for (const project of [...listed, unvaulted]) await list(project);
    for (const project of listed) await vaulted(project);
    await site.view(1280, readingHeight, false);
    const readFromProjects = async () => {
      expect((await site.open("/?utm=a%20b#projects")).status).toBe(200);
      await shown(named("radio", "Funded", { within: projects })).toMatchObject({ visible: true, checked: true });
      const aligned = await scrollSettled();
      await site.wheel(0, -100);
      await expect.poll(() => site.scrollY(), { timeout: journeyMs }).toBeLessThan(aligned);
    };

    await readFromProjects();
    await site.reveal(named("radio", "All projects", { within: projects }));
    const reading = await scrollSettled();
    await site.click(named("radio", "All projects", { within: projects }));
    await at("/?utm=a+b&projects=all#projects");
    await shown(named("link", nameOf(unvaulted), { exact: false, within: projects })).toMatchObject({ count: 1 });
    expect(await scrollSettled()).toBe(reading);

    await readFromProjects();
    await site.reveal(named("button", "Maintainer"));
    const above = await scrollSettled();
    await site.click(named("button", "Maintainer"));
    await at("/?utm=a+b&audience=maintainer#projects");
    await shown(maintainerHeading).toMatchObject({ visible: true });
    expect(await scrollSettled()).toBe(above);
  });
});

// spec/frontend/poolListing.md, "Story: Pick a project from the Featured and Community sections"
describe("Pick a project from the Featured and Community 2", () => {
  // spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
  it("Community shows ten rows to a page in registry", async () => {
    const long = `${"Reproducible builds for every release ".repeat(14)}and more.`;
    const first = pool("j4-a01", 1420, "100000000", "$100", { description: long });
    const many: ReadonlyArray<Listed> = [first, ...Array.from({ length: 11 }, (_, index) => pool(`j4-a${String(index + 2).padStart(2, "0")}`, 1421 + index, "100000000", "$100"))];
    for (const project of many) await list(project);
    for (const project of many) await vaulted(project);
    expect((await site.open("/")).status).toBe(200);
    const community = named("region", "Community", { within: projects });
    const pages: Target = { label: "Community project pages", within: community };
    const row = (project: Listed) => named("link", nameOf(project), { exact: false, within: community });
    await shown(row(first)).toMatchObject({ count: 1, visible: true });
    for (const project of many.slice(0, 10)) await shown(row(project)).toMatchObject({ count: 1 });
    for (const project of many.slice(10)) await shown(row(project)).toMatchObject({ count: 0 });
    await shown({ text: "1 / 2", exact: true, within: community }).toMatchObject({ visible: true });
    const cut = `${Array.from(long).slice(0, 500).join("").trimEnd()}...`;
    expect(Array.from(long).length).toBeGreaterThan(500);
    expect(await textOf(row(first))).toContain(cut);

    await site.click(named("button", "Next page", { within: community }));
    await shown({ text: "2 / 2", exact: true, within: community }).toMatchObject({ visible: true });
    for (const project of many.slice(10)) await shown(row(project)).toMatchObject({ count: 1, visible: true });
    await shown(row(first)).toMatchObject({ count: 0 });
    await shown(pages).toMatchObject({ visible: true });
    await shown(named("heading", "Leaderboard")).toMatchObject({ count: 0 });
  });
});

const summaryPath = "/data/points-summary.json";
const topContributors = named("region", "Top contributors");
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const summaryContributors = [
  { actor: { id: "MDQ6VXNlcjE4NjMzMjY0", login: "renamed-owner" }, total: 9500 },
  { actor: { id: "U_lalalune", login: "LalaLune" }, total: 9000 },
  { actor: { id: "U_shawmakesmagic", login: "shawmakesmagic" }, total: 8000 },
  { actor: { id: "U_top_ada", login: "top-ada" }, total: 700 },
  { actor: { id: "U_top_grace", login: "top-grace" }, total: 700 },
  ...Array.from({ length: 10 }, (_, index) => ({ actor: { id: `U_top_${String(index + 1).padStart(2, "0")}`, login: `top-${String(index + 1).padStart(2, "0")}` }, total: 600 - index * 10 })),
];
const standingsSummary = (collectedThrough?: string | null) => ({
  schemaVersion: "1",
  ruleVersion: "slop-points-v1",
  generatedAt: new Date().toISOString(),
  indexDigest: "a".repeat(64),
  totals: { contributors: summaryContributors.length, points: summaryContributors.reduce((sum, entry) => sum + entry.total, 0) },
  contributors: summaryContributors,
  ...(collectedThrough === undefined ? {} : { collectedThrough }),
});

const summaryAnswers = async () => (await site.answered()).filter((sent) => sent.method === "GET" && sent.path === summaryPath).length;

async function homeAfterSummary() {
  const before = await summaryAnswers();
  expect((await site.open("/")).status).toBe(200);
  await shown(contributorHeading).toMatchObject({ visible: true });
  await expect.poll(summaryAnswers, { timeout: journeyMs }).toBe(before + 1);
}

async function homeHidesSummary(body: unknown) {
  await site.serve(summaryPath, 200, standingsSummary(hoursAgo(1)));
  await homeAfterSummary();
  await shown(topContributors).toMatchObject({ visible: true });
  await site.serve(summaryPath, 200, body);
  await homeAfterSummary();
  await shown(named("region", "Projects")).toMatchObject({ visible: true });
  await shown(topContributors).toMatchObject({ count: 0 });
}

// spec/frontend/presentation.md, "Story: See who is contributing now on Home"; spec/frontend/projections.md, "Story: Read public standings without the owners' own accounts"
describe("See who is contributing now on Home", () => {
  // spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"; spec/frontend/presentation.md, "Home keeps distinct contribution and report entry points and generic agent setup"
  it("Home ranks the top ten without the owners while fresh", async () => {
    await site.serve(summaryPath, 200, standingsSummary(hoursAgo(5.5)));
    await homeAfterSummary();
    await shown(topContributors).toMatchObject({ visible: true });
    const text = await textOf(topContributors);
    expect([text.includes("Updated 5 h ago"), text.includes("LalaLune"), /shawmakesmagic/iu.test(text), text.includes("top-10"), text.includes("top-08")]).toEqual([true, false, false, false, true]);
    await shown(named("link", "top-", { exact: false, within: topContributors })).toMatchObject({ count: 10 });
    await shown(named("link", "top-ada", { within: topContributors })).toMatchObject({ href: "/contributors/top-ada" });
    expect([/1\s*top-ada/u.test(text), /1\s*top-grace/u.test(text), /3\s*top-01/u.test(text), text.indexOf("top-grace") < text.indexOf("top-01")]).toEqual([true, true, true, true]);
    await shown(named("link", "All contributors", { within: topContributors })).toMatchObject({ visible: true, href: "/points" });
    await shown(named("button", "Next page", { within: topContributors })).toMatchObject({ count: 0 });
    expect((await site.box(projects))?.top ?? Number.POSITIVE_INFINITY).toBeLessThan((await site.box(topContributors))?.top ?? Number.NEGATIVE_INFINITY);
    await accessible();
    await site.view(390, 844, false);
    await accessible();
    await site.restore();

    const inexact = hoursAgo(1).replace(/\.\d{3}Z$/u, "Z");
    for (const hidden of [standingsSummary(hoursAgo(36)), standingsSummary(hoursAgo(-1 / 6)), standingsSummary(null), standingsSummary(inexact), standingsSummary()]) {
      await homeHidesSummary(hidden);
    }

    await site.serve(summaryPath, 200, standingsSummary(hoursAgo(1)));
    await homeAfterSummary();
    await shown(topContributors).toMatchObject({ visible: true });
    await site.allow(`^503 GET ${summaryPath}$`, "^console Failed to load resource: the server responded with a status of 503");
    await site.fail("GET", summaryPath, 503, "Points temporarily unavailable");
    await homeAfterSummary();
    await shown(topContributors).toMatchObject({ count: 0 });
    await shown(named("button", "Retry points")).toMatchObject({ count: 0 });
  });
});

// spec/frontend/presentation.md, "Story: Choose the contributor or maintainer journey on Home"; spec/ui/copy.md, "Story: Copy a value and know whether it worked"
describe("Choose the contributor or maintainer journey on Home", () => {
  // spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"; spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"; spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"; spec/ui/copy.md, "Success settles back to ready; failure stays until the next attempt"
  it("the switch sets the heading, the prompt and the", async () => {
    const contributorPrompt = "Read https://slop.cash/contribute/SKILL.md and follow it.";
    const maintainerPrompt = "Read https://slop.cash/maintain/SKILL.md and follow it.";
    expect((await site.open("/")).status).toBe(200);
    await shown(named("button", "Contributor")).toMatchObject({ visible: true });
    await shown(prompt).toMatchObject({ text: contributorPrompt });
    await shown(named("link", "Claude Code")).toMatchObject({ visible: true, href: `claude://code/new?q=${encodeURIComponent(contributorPrompt)}` });
    await shown(named("link", "Codex")).toMatchObject({ visible: true, href: `codex://new?prompt=${encodeURIComponent(contributorPrompt)}` });
    await shown(named("link", "Cursor")).toMatchObject({ visible: true, href: `cursor://anysphere.cursor-deeplink/prompt?text=${encodeURIComponent(encodeURIComponent(contributorPrompt))}` });
    await shown(named("link", "Antigravity")).toMatchObject({ visible: true, href: `antigravity://open?prompt=${encodeURIComponent(contributorPrompt)}` });
    await shown(named("link", "OpenClaw")).toMatchObject({ visible: true, href: `openclaw://agent?message=${encodeURIComponent(contributorPrompt)}` });
    await shown(named("link", "Hermes Agent")).toMatchObject({ visible: true, href: `hermes://skill/install?identifier=${encodeURIComponent("https://slop.cash/contribute/SKILL.md")}` });
    await shown(named("link", "GitHub Copilot")).toMatchObject({ visible: true, href: `ghapp://session/new?prompt=${encodeURIComponent(contributorPrompt)}` });
    await shown(named("link", "Grok Bot")).toMatchObject({ visible: true, href: `grokbot://app/v1/prompt?text=${encodeURIComponent(contributorPrompt)}` });
    await shown(named("link", "Meta Muse")).toMatchObject({ visible: true, href: "https://agent.meta.ai/chat" });
    await shown(named("link", "OpenCode")).toMatchObject({ visible: true, href: "opencode://" });
    await shown(named("link", "Meta AI (Muse Spark)")).toMatchObject({ count: 0 });
    await shown(named("link", "ChatGPT")).toMatchObject({ count: 0 });

    const copyButton = named("button", "Copy agent prompt", { exact: false });
    expect(await copyOutcome()).toBe("Ready");
    await site.click(copyButton);
    await expect.poll(copyOutcome, { timeout: journeyMs }).not.toBe("Ready");
    const answered = await copyOutcome();
    if (answered === "Copied") await expect.poll(copyOutcome, { timeout: journeyMs }).toBe("Ready");
    else {
      expect(answered).toBe("CopyFailed");
      await site.click(copyButton);
      await expect.poll(copyOutcome, { timeout: journeyMs }).not.toBe("Ready");
    }

    await site.click(copyButton);
    await expect.poll(copyOutcome, { timeout: journeyMs }).not.toBe("Ready");
    await site.click(named("button", "Maintainer"));
    await at("/?audience=maintainer");
    await shown(maintainerHeading).toMatchObject({ visible: true });
    await shown(contributorHeading).toMatchObject({ count: 0 });
    await shown(prompt).toMatchObject({ text: maintainerPrompt });
    await shown(named("link", "Claude Code")).toMatchObject({ href: `claude://code/new?q=${encodeURIComponent(maintainerPrompt)}` });
    await shown(named("link", "Hermes Agent")).toMatchObject({ href: `hermes://skill/install?identifier=${encodeURIComponent("https://slop.cash/maintain/SKILL.md")}` });
    expect(await copyOutcome()).toBe("Ready");

    await site.click(named("button", "Contributor"));
    await at("/");
    await shown(contributorHeading).toMatchObject({ visible: true });
    await shown(prompt).toMatchObject({ text: contributorPrompt });
    await shown(named("link", "Hermes Agent")).toMatchObject({ href: `hermes://skill/install?identifier=${encodeURIComponent("https://slop.cash/contribute/SKILL.md")}` });

    await site.open("/?audience=maintainer#projects");
    await shown(maintainerHeading).toMatchObject({ visible: true });
    await shown(projects).toMatchObject({ visible: true });
  });

  // spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"; spec/frontend/projections.md, "Interface capability requirements survive responsive and accessibility modes"
  it("the campaign keeps one whole accessible heading with", async () => {
    expect((await site.open("/")).status).toBe(200);
    await site.view(1280, 900, true);
    await shown(contributorHeading).toMatchObject({ count: 1, visible: true });
    await site.view(375, 812, false);
    await shown(contributorHeading).toMatchObject({ count: 1, visible: true });
    await accessible();
  });

  // spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
  it("with motion the campaign deletes its action and", async () => {
    await site.view(1280, 900, false);
    expect((await site.open("/")).status).toBe(200);
    const visible = async () => (await textOf(contributorHeading)).replace(/\s+/gu, " ");
    const height = async () => {
      const box = await site.box(contributorHeading);
      return box === null ? 0 : box.bottom - box.top;
    };
    await shown(contributorHeading).toMatchObject({ count: 1, visible: true });
    const before = await height();
    expect(before).toBeGreaterThan(0);
    await expect.poll(visible, { timeout: journeyMs }).toBe("MAKE MONEY SECURING THE WEB.");
    await shown(contributorHeading).toMatchObject({ count: 1, visible: true });
    expect(await height()).toBe(before);

    await site.view(1280, 900, true);
    await expect.poll(visible, { timeout: journeyMs }).toBe("MAKE MONEY SHIPPING OPEN SOURCE.");
    await shown(contributorHeading).toMatchObject({ count: 1, visible: true });
    expect(await height()).toBe(before);
  });
});

const directory = Array.from({ length: 26 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return { actorId: `U_cdir${number}`, githubId: String(4_200_001 + index), login: `cdir-${number}` };
});

// spec/backend/accounts.md, "Story: Sign in with GitHub and keep one immutable account"; spec/ui/pagination.md, "Story: Move through pages without leaving the list"
describe("Find a contributor in the public directory", () => {
  // spec/backend/accounts.md, "Public reads show only public open members and never publish anything"; spec/ui/pagination.md, "The page stays within the pages that exist"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
  it("Contributors lists the public members matching ?q in", async () => {
    for (const member of directory) await site.sql("INSERT OR IGNORE INTO points_members(actor_id,github_id,login,joined_at,public) VALUES(?,?,?,'2026-11-01T00:00:00.000Z',1)", member.actorId, member.githubId, member.login);
    const people = named("region", "People");
    const person = (login: string) => named("link", login, { within: people });

    await opened("/points?q=cdir-", "Contributors");
    await shown({ text: "26 people", exact: true, within: people }).toMatchObject({ visible: true });
    for (const member of directory.slice(0, 24)) await shown(person(member.login)).toMatchObject({ count: 1, href: `/contributors/${member.login}` });
    for (const member of directory.slice(24)) await shown(person(member.login)).toMatchObject({ count: 0 });
    await shown({ text: "1 / 2", exact: true, within: people }).toMatchObject({ visible: true });
    await shown(named("button", "Retry contributors", { within: people })).toMatchObject({ visible: true });
    expect(await textOf(people)).not.toMatch(/points/iu);
    await shown(named("heading", "Leaderboard")).toMatchObject({ count: 0 });
    await shown(named("group", "Leaderboard period")).toMatchObject({ count: 0 });

    await site.click(named("button", "Next page", { within: people }));
    await shown({ text: "2 / 2", exact: true, within: people }).toMatchObject({ visible: true });
    for (const member of directory.slice(24)) await shown(person(member.login)).toMatchObject({ count: 1, visible: true });
    await shown(person("cdir-01")).toMatchObject({ count: 0 });

    await shown(named("link", "Rules")).toMatchObject({ count: 0 });
    await site.click(named("button", "Rules"));
    await shown(named("link", "Rules")).toMatchObject({ visible: true, href: "/protocol/points-v1.md" });
    await shown(named("link", "JSON")).toMatchObject({ visible: true, href: "/data/points.json" });

    await opened("/points?q=cdir-1", "Contributors");
    await shown({ text: "10 people", exact: true, within: people }).toMatchObject({ visible: true });
    await shown(person("cdir-10")).toMatchObject({ count: 1, visible: true });
    await shown(person("cdir-01")).toMatchObject({ count: 0 });
    await shown({ label: "People pages", within: people }).toMatchObject({ count: 0 });

    await opened("/points#people", "Contributors");
    await shown(people).toMatchObject({ visible: true });
    expect((await site.layout()).mains).toBe(1);
  });
});

function pointsManifest(projectId: string, repositories: ReadonlyArray<RegisteredRepository>, skillSourcePath?: string, reward?: Listed["reward"]) {
  const manifest = manifestOf({ id: projectId, tier: "community", repositoryId: 0, reward });
  return {
    ...manifest,
    authority: { ...manifest.authority, repositoryNodeId: repositories[0]?.nodeId ?? "" },
    repositories: repositories.map(({ id, aliases, displayName, githubUrl, description, integrationBranch, nodeId }) => ({ id, aliases, displayName, githubUrl, description, integrationBranch, nodeId })),
    skill: { ...manifest.skill, ...(skillSourcePath === undefined ? {} : { sourcePath: skillSourcePath }) },
  };
}

const censusCounts = { merged: 17, open: 3, closed: 2 } as const;
const profileOnly = { id: "MDQ6VXNlcjEyMzQ1Njc=", login: "profile-only-contributor", avatarUrl: "https://avatars.githubusercontent.com/u/1234567", counts: { merged: 0, open: 3, closed: 2 } } as const;
const pullRequestLinks = [["Merged", "is:merged", "merged"], ["Open", "is:open", "open"], ["Closed", "is:closed is:unmerged", "closed"]] as const;

async function publishPoints(leaderboard: LeaderboardTransport = "whole", reward?: Listed["reward"]) {
  const published = await site.published(leaderboard);
  const { registered, projects: registeredProjects } = published.registry;
  const projectIds = [...new Set(registered.map((repository) => repository.projectId))];
  const skillPaths = new Map(registeredProjects.map((project) => [project.id, project.skillSourcePath]));
  await site.serve("/api/v1/projects", 200, { schemaVersion: "1", projects: projectIds.map((id) => pointsManifest(id, registered.filter((repository) => repository.projectId === id), skillPaths.get(id), reward)) });
  const [leader] = published.leaders;
  const [primary] = registered;
  if (leader === undefined || primary === undefined) throw new Error("the published Points fixture has no leader or repository");
  const now = new Date().toISOString();
  await site.serve("/data/profiles.json", 200, {
    schemaVersion: "1",
    startedAt: now,
    generatedAt: now,
    repositories: registered.map((repository) => ({ repository: repository.id, count: repository.id === primary.id ? [censusCounts, profileOnly.counts].reduce((sum, counts) => sum + counts.merged + counts.open + counts.closed, 0) : 0, excluded: 0 })),
    people: [
      { id: leader.id, login: leader.login, avatarUrl: leader.avatarUrl, repositories: [{ repository: primary.id, ...censusCounts }] },
      { id: profileOnly.id, login: profileOnly.login, avatarUrl: profileOnly.avatarUrl, repositories: [{ repository: primary.id, ...profileOnly.counts }] },
    ],
  });
  return { ...published, leader, primary };
}

const slopPoints = named("region", "Slop Points");
const contributorProfile = named("region", "Contributor profile");
const pointsIndexPath = "/data/points.json";
const shardPathPattern = /^\/data\/points\/[0-9a-f]\.json$/u;

async function readsOf(matches: (path: string) => boolean) {
  return (await site.sent()).filter((sent) => sent.method === "GET" && matches(sent.path)).length;
}

async function profileOf(leader: PublishedActor) {
  await site.open(`/contributors/${leader.login}`);
  await shown(heading(leader.login)).toMatchObject({ visible: true });
}

// spec/frontend/projections.md, "Story: Read public standings without the owners' own accounts"
describe("Read public standings without the owners' own", () => {
  // spec/frontend/projections.md, "A month with no archived record ranks everyone but the owner accounts, and says when a share is not listed"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
  it("an open month's leaderboard lists no owner", async () => {
    const { primary, leaders } = await publishPoints("whole", { rewardStartAt: "2026-09-01T00:00:00.000Z" });
    await site.serve("/data/cycles/index.json", 200, { schemaVersion: "1", generatedAt: "2026-10-01T00:00:00.000Z", cycles: [] });
    expect(leaders.some((leader) => leader.login === "lalalune")).toBe(true);
    await site.open(`/cycles/${primary.projectId}/2026-09`);
    const allocation = named("region", "September 2026");
    await shown(allocation).toMatchObject({ visible: true });
    const text = await textOf(allocation);
    expect([/lalalune/iu.test(text), /#3\s+NubsCarson\b[^#]*\b2\.93%/u.test(text)]).toEqual([false, true]);
    await shown({ text: unlistedShareText, exact: true, within: allocation }).toMatchObject({ visible: true });
    await accessible();
  });

  // spec/frontend/projections.md, "A month with no archived record ranks everyone but the owner accounts, and says when a share is not listed"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
  it("a prize pot's month lists its standings with the owners and no note", async () => {
    const { primary, leaders } = await publishPoints("whole", {
      kind: "external-prize-share",
      fundingState: "external-opportunity",
      rewardStartAt: "2026-09-01T00:00:00.000Z",
      externalOpportunity: { name: "Open prize", advertisedAmountDisplay: "Undisclosed" },
    });
    await site.serve("/data/cycles/index.json", 200, { schemaVersion: "1", generatedAt: "2026-10-01T00:00:00.000Z", cycles: [] });
    expect(leaders.some((leader) => leader.login === "lalalune")).toBe(true);
    await site.open(`/cycles/${primary.projectId}/2026-09`);
    const allocation = named("region", "September 2026");
    await shown(allocation).toMatchObject({ visible: true });
    expect(/#\d+\s+lalalune\b/iu.test(await textOf(allocation))).toBe(true);
    await shown({ text: unlistedShareText, exact: true, within: allocation }).toMatchObject({ count: 0 });
    await accessible();
  });

  // spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"; spec/points/seasons.md, "The season table ranks members by Points alone, and equal Points share a rank"
  it("a season only an owner scored in ranks nobody", async () => {
    await site.published("whole");
    const manifestText = JSON.stringify({ slopbot: { seasons: true } });
    const manifestSha256 = await Effect.runPromise(Effect.provide(sha256Hex(manifestText), webCrypto));
    const revision = { projectId: "eliza", revision: 1, manifestSha256, createdAt: "2024-01-01T00:00:00.000Z" };
    const season = (id: string, month: string) => ({ id, theme: id, fromMonth: month, throughMonth: month, projects: [{ projectId: "eliza", revision: 1 }] });
    await site.serve("/seasons.json", 200, { schemaVersion: "1", seasons: [season("owner-only", "2024-09"), season("ranked", "2024-07"), season("unscored", "2024-02")] });
    await site.serve("/api/v1/project-revisions", 200, { schemaVersion: "1", revisions: [revision] });
    await site.serve("/api/v1/project-revisions/eliza/1", 200, { schemaVersion: "1", projectId: "eliza", revision: 1, manifestSha256, manifestText });
    await site.serve("/data/leaderboard.json", 200, { generatedAt: "2026-10-01T00:00:00.000Z", window: { from: "2026-09-01T00:00:00.000Z", to: "2026-10-01T00:00:00.000Z" }, repositories: [] });
    await site.open("/seasons");
    const unscored = "No accepted-work Points recorded for opted-in projects in this season yet.";
    for (const [id, ranksNobody, scoresNobody, links] of [["owner-only", true, false, 0], ["ranked", false, false, 1], ["unscored", false, true, 0]] as const) {
      const table = named("region", id);
      await shown(table).toMatchObject({ visible: true });
      const text = await textOf(table);
      expect([id, text.includes(noRankedContributorsText), text.includes(unscored), /lalalune/iu.test(text)]).toEqual([id, ranksNobody, scoresNobody, false]);
      await shown(named("region", `${id}: contributors ranked by Points`, { within: table })).toMatchObject({ count: links });
    }
    await accessible();
  });

  // spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"; spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
  it("Home ranks the summary the journal publishes", async () => {
    const { summary } = await publishPoints();
    const published: unknown = JSON.parse(summary);
    const collectedThrough = typeof published === "object" && published !== null && "collectedThrough" in published ? published.collectedThrough : undefined;
    const collectedAt = typeof collectedThrough === "string" ? Date.parse(collectedThrough) : Number.NaN;
    expect(Number.isFinite(collectedAt)).toBe(true);
    await site.serve(summaryPath, 200, published);
    await site.clock(new Date(collectedAt + 30.5 * 3_600_000).toISOString());
    await homeAfterSummary();
    await shown(topContributors).toMatchObject({ visible: true });
    const text = await textOf(topContributors);
    expect([text.includes("Updated 30 h ago"), /lalalune|shawmakesmagic/iu.test(text)]).toEqual([true, false]);
  });
});

// spec/frontend/views.md, "Story: Read a contributor's profile"; spec/points/projectionTransport.md, "Story: Read the published projection without mistaking a reset for a refusal"
describe("Read a contributor's profile over the published", () => {
  // spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
  it("a contributor's address shows who they are and their", async () => {
    const { leader, leaders } = await publishPoints();
    await profileOf(leader);
    await shown(named("link", `GitHub · @${leader.login}`)).toMatchObject({ visible: true, href: `https://github.com/${leader.login}` });
    await shown(contributorProfile).toMatchObject({ visible: true });
    for (const [label, query, key] of pullRequestLinks)
      await shown(named("link", `${censusCounts[key]} ${label}`, { within: contributorProfile })).toMatchObject({ visible: true, href: contributorPullSearchUrl(leader.login, query) });
    await expect.poll(() => readsOf((path) => shardPathPattern.test(path)), { timeout: journeyMs }).toBeGreaterThanOrEqual(16);
    expect(await readsOf((path) => path === pointsIndexPath)).toBeGreaterThanOrEqual(1);
    await shown(named("button", "Retry points", { within: slopPoints })).toMatchObject({ count: 0 });
    expect(await textOf(slopPoints)).not.toMatch(/\bpts\b|\bTotal\b/u);
    await accessible();

    expect((await site.open("/contributors/no-such-slop-login-zz9")).status).toBe(200);
    await shown(named("heading", "@no-such-slop-login-zz9 not found")).toMatchObject({ visible: true });
    await shown(named("link", "Find a contributor")).toMatchObject({ visible: true, href: "/points" });
    await shown(named("link", "GitHub · @no-such-slop-login-zz9")).toMatchObject({ count: 0 });

    await profileOf(profileOnly);
    await shown(named("link", `GitHub · @${profileOnly.login}`)).toMatchObject({ visible: true, href: `https://github.com/${profileOnly.login}` });
    for (const [label, query, key] of pullRequestLinks)
      await shown(named("link", `${profileOnly.counts[key]} ${label}`, { within: contributorProfile })).toMatchObject({ visible: true, href: contributorPullSearchUrl(profileOnly.login, query) });
    const absentCensus = leaders[1];
    if (absentCensus === undefined) throw new Error("the published Points fixture has no second leader");
    await profileOf(absentCensus);
    await shown(named("link", `GitHub · @${absentCensus.login}`)).toMatchObject({ visible: true, href: `https://github.com/${absentCensus.login}` });
    for (const [label] of pullRequestLinks) await shown(named("link", `0 ${label}`, { within: contributorProfile })).toMatchObject({ count: 0 });
    await shown({ text: "Total", exact: true }).toMatchObject({ count: 0 });
    await shown({ text: "Penalty history" }).toMatchObject({ count: 0 });
    await accessible();
    await site.view(320, 640, false);
    await site.enlarge(named("main"));
    await accessible();
    await site.restore();
  });

  // spec/points/publication.md, "The published Points name the newest instant their collected work reaches"
  it("a project's standings say what their work counts through", async () => {
    const { primary } = await publishPoints();
    await site.allow(`^404 GET /api/v1/projects/${primary.projectId}/wanted$`);
    await site.open(`/projects/${encodeURIComponent(primary.projectId)}`);
    const { collectedThrough } = (await site.fetch("GET", "/data/points-summary.json")).body as { readonly collectedThrough: string };
    await shown({ text: formatDateTime(collectedThrough), exact: true }).toMatchObject({ visible: true });
    await shown({ text: "Counts work through" }).toMatchObject({ visible: true });
    await accessible();
  });

  // spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/points/projectionTransport.md, "A reset read of the published index or a shard is repeated at most three times"
  it("a Points journal that cannot load keeps the", async () => {
    const { leader } = await publishPoints();
    await site.allow(`^503 GET ${pointsIndexPath}$`, "^console Failed to load resource: the server responded with a status of 503");
    await site.fail("GET", pointsIndexPath, 503, "Points temporarily unavailable");
    await profileOf(leader);
    const retry = named("button", "Retry points", { within: slopPoints });
    await shown(retry).toMatchObject({ visible: true });
    await shown({ text: "Unavailable", within: slopPoints }).toMatchObject({ visible: true });
    await shown(named("link", `GitHub · @${leader.login}`)).toMatchObject({ visible: true });
    await shown({ text: "Data last updated", within: slopPoints }).toMatchObject({ count: 0 });
    expect(await readsOf((path) => shardPathPattern.test(path))).toBe(0);

    const before = await readsOf((path) => path === pointsIndexPath);
    expect(before).toBe(1);
    await site.unfail("GET", pointsIndexPath);
    await site.click(retry);
    await expect.poll(() => readsOf((path) => shardPathPattern.test(path)), { timeout: journeyMs }).toBe(16);
    await shown(retry).toMatchObject({ count: 0 });
    expect(await readsOf((path) => path === pointsIndexPath)).toBe(before + 1);
    await shown({ text: "Data last updated", within: slopPoints }).toMatchObject({ count: 0 });
  });

  for (const corrupted of [false, true])
    // spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"; spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
    it("a profile reads a leaderboard published in parts", async () => {
      const { leader, parts } = await publishPoints("parts");
      const [first] = parts;
      expect(first).toBeDefined();
      if (corrupted && first !== undefined) await site.serveBytes(first, 200, new TextEncoder().encode("changed"), "text/plain; charset=utf-8");
      await profileOf(leader);
      if (!corrupted) {
        await shown(contributorProfile).toMatchObject({ visible: true });
        await shown(named("link", `GitHub · @${leader.login}`)).toMatchObject({ visible: true });
        expect(await readsOf((path) => path === "/data/leaderboard.json")).toBeGreaterThanOrEqual(1);
        expect(await readsOf((path) => parts.includes(path))).toBeGreaterThanOrEqual(parts.length);
        return;
      }
      await shown(named("button", "Retry")).toMatchObject({ visible: true });
      await shown({ text: "Could not load" }).toMatchObject({ visible: true });
      await shown(contributorProfile).toMatchObject({ count: 0 });
      await shown(named("link", `GitHub · @${leader.login}`)).toMatchObject({ count: 0 });
      expect(await readsOf((path) => path === first)).toBeGreaterThanOrEqual(1);

      await site.published("parts");
      await site.click(named("button", "Retry"));
      await shown(contributorProfile).toMatchObject({ visible: true });
      await shown(named("link", `GitHub · @${leader.login}`)).toMatchObject({ visible: true });
    });

  // spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
  it("a contributor renamed since an archived cycle keeps", async () => {
    const { leader, primary } = await publishPoints();
    const [paid] = paidCycle.contributors;
    expect(paid).toBeDefined();
    if (paid === undefined) return;
    const archived = {
      ...paidCycle,
      projectId: primary.projectId,
      cycleId: "2026-07",
      generatedAt: "2026-08-10T00:00:00.000Z",
      contributionWindow: { from: "2026-07-01T00:00:00.000Z", to: "2026-08-01T00:00:00.000Z" },
      reviewEndsAt: "2026-08-15T00:00:00.000Z",
      approvedAt: "2026-08-05T00:00:00.000Z",
      settledAt: "2026-08-08T00:00:00.000Z",
      contributors: [{ ...paid, actor: { id: leader.id, login: `${leader.login}-old` }, score: 70 }],
    };
    await site.serve("/data/cycles/index.json", 200, { schemaVersion: "1", generatedAt: archived.generatedAt, cycles: [archived] });
    const payments = named("region", "Awards and payments");
    const pastCycle = named("link", `Project ${primary.projectId} · ${formatMonth("2026-07")}`, { within: payments });

    await profileOf(leader);
    await shown(pastCycle).toMatchObject({ visible: true, href: `/cycles/${primary.projectId}/2026-07` });
    await expect.poll(() => textOf(payments), { timeout: journeyMs }).toContain(`${pointsText(210)} pts`);
    expect(await textOf(payments)).toContain(`${formatRewardMinor(BigInt(paid.paidMinor))} USDC`);
    await shown(named("link", `GitHub · @${leader.login}`)).toMatchObject({ visible: true });
    await expect.poll(() => readsOf((path) => shardPathPattern.test(path)), { timeout: journeyMs }).toBeGreaterThanOrEqual(16);
    await shown({ text: "Loading", exact: true, within: slopPoints }).toMatchObject({ count: 0 });

    await site.click(pastCycle);
    await at(`/cycles/${primary.projectId}/2026-07`);
    await shown(heading(`Project ${primary.projectId} · ${formatMonth("2026-07")}`)).toMatchObject({ visible: true });
    await site.back();
    await at(`/contributors/${leader.login}`);
    await shown(pastCycle).toMatchObject({ visible: true });
    await profileOf(leader);
    await shown(pastCycle).toMatchObject({ visible: true });
    await accessible();
  });
});

// spec/frontend/views.md, "Story: Read a project's rewards and activity at a glance"
describe("Know when a month is due to be paid", () => {
  // spec/frontend/views.md, "A cycle page publishes the month's pay day, and reads late only when a published record shows the month unsettled after it"
  it("a cycle page names the pay day, late only on record", async () => {
    const { primary } = await publishPoints();
    const november = `/cycles/${primary.projectId}/2026-11`;
    const index = (cycles: ReadonlyArray<typeof paidCycle>) => site.serve("/data/cycles/index.json", 200, { schemaVersion: "1", generatedAt: "2026-12-01T00:00:00.000Z", cycles });
    const record = (settledAt: string | null) => ({
      ...paidCycle,
      projectId: primary.projectId,
      cycleId: "2026-11",
      state: settledAt === null ? ("review" as const) : ("paid" as const),
      generatedAt: "2026-12-01T00:00:00.000Z",
      contributionWindow: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" },
      reviewEndsAt: null,
      approvedAt: null,
      settledAt,
      contributors: [],
    });
    const stage = async (now: string, words: string, absent: ReadonlyArray<string>) => {
      await site.clock(now);
      await site.open(november);
      await shown(heading(`Project ${primary.projectId} · ${formatMonth("2026-11")}`)).toMatchObject({ visible: true });
      await shown({ text: words, exact: true }).toMatchObject({ visible: true });
      for (const text of absent) await shown({ text, exact: false }).toMatchObject({ count: 0 });
    };

    await index([record(null)]);
    await stage("2026-12-08T12:00:00.000Z", "Pay day Dec 10, 2026", ["still owed"]);
    await stage("2026-12-10T00:00:00.000Z", "Late, pay day was Dec 10, 2026, still owed", []);

    await index([record("2026-12-09T00:00:00.000Z")]);
    await stage("2026-12-11T00:00:00.000Z", "Paid Dec 9, 2026", ["still owed", "Pay day"]);
    await accessible();
  });
});

// spec/frontend/projections.md, "Story: Read Points standings with equal ranks for equal totals"
describe("Read an external prize's final standing after the ledger moves on", () => {
  // spec/frontend/projections.md, "An external prize's standing freezes at its deadline and gives its founder nothing"; spec/points/window.md, "An external prize's event standing is stored once, after its deadline and on complete data, and never changes"
  it("a cycle page of an event the ledger no longer reaches shows the stored standing", async () => {
    const startsAt = "2026-08-10T00:00:00.000Z";
    const deadlineAt = "2026-08-25T12:00:00.000Z";
    const { primary } = await publishPoints("whole", { kind: "external-prize-share", fundingState: "external-opportunity", feeBasisPoints: 1000, rewardStartAt: startsAt, externalOpportunity: { name: "Cup", advertisedAmountDisplay: "$100,000", deadlineAt, founderPledge: { githubId: "1200", basisPoints: 5000 } } });
    await site.serve("/data/cycles/index.json", 200, { schemaVersion: "1", generatedAt: "2026-12-01T00:00:00.000Z", cycles: [] });
    await site.clock("2026-12-11T00:00:00.000Z");
    await site.sql(
      "INSERT INTO event_standings(project_id,starts_at,deadline_at,contributors,source_sha256,stored_at) VALUES(?,?,?,?,?,'2026-08-26T00:00:00.000Z')",
      primary.projectId,
      startsAt,
      deadlineAt,
      JSON.stringify([{ githubId: "1201", login: "ada", points: 60 }, { githubId: "1200", login: "founder", points: 30 }, { githubId: "1202", login: "eve", points: 30 }]),
      "a".repeat(64),
    );
    expect((await site.open(`/cycles/${primary.projectId}/2026-08`)).status).toBe(200);
    await shown(heading(`Project ${primary.projectId} · ${formatMonth("2026-08")}`)).toMatchObject({ visible: true });
    await shown({ text: "Final standing", exact: true }).toMatchObject({ visible: true });
    await shown({ text: "External prize · not paid by Slop", exact: true }).toMatchObject({ visible: true });
    const standing = { label: `Project ${primary.projectId} final standing` } satisfies Target;
    const rows = await textOf(standing);
    expect(rows.replace(/\s+/gu, " ")).toContain("#1 ada 60 30.00% share #2 founder 30 Excluded #2 eve 30 15.00% share");
    await accessible();
  });
});

const configuredPool = pool("j4-pool-set", 1440, "500000000", "$500");
const promisedPool = pool("j4-pool-promise", 1441, "250000000", "$250", { reward: { honorSystem: true } });

// spec/frontend/projections.md, "Story: Show a monthly amount only while the vault holds it"
describe("Show a monthly amount only while the vault holds it", () => {
  // spec/frontend/projections.md, "Listings tag a positive current amount as Vaulted, Promised or Configured, and say when it is not vaulted"; spec/frontend/poolListing.md, "A monthly pool is listed only in a month its vaults fund, and a funding read that cannot be used lists it on its amount"; spec/frontend/projections.md, "An owner's honor-system promise shows this month's amount as promised, never as vault-backed"
  it("Home and /sponsors leave out a pool its vault does not fund, promised or not", async () => {
    const control = pool("j4-pool-control", 1461, "50000000", "$50");
    for (const project of [configuredPool, promisedPool, control]) await list(project);
    await vaulted(control);
    expect((await site.open("/")).status).toBe(200);
    await shown(named("link", nameOf(control), { exact: false, within: projects })).toMatchObject({ count: 1, visible: true });
    for (const project of [configuredPool, promisedPool]) await shown(named("link", nameOf(project), { exact: false, within: projects })).toMatchObject({ count: 0 });
    await shown({ text: "Promised", within: projects }).toMatchObject({ count: 0 });
    await shown({ text: "Configured", within: projects }).toMatchObject({ count: 0 });

    await opened("/sponsors", "Fund a project");
    await shown(named("link", nameOf(control), { exact: false })).toMatchObject({ visible: true });
    for (const project of [configuredPool, promisedPool]) await shown(named("link", nameOf(project), { exact: false })).toMatchObject({ count: 0 });
    await shown({ text: "$500 monthly · Configured · Not vaulted" }).toMatchObject({ count: 0 });
    await shown({ text: "$250 monthly · Promised · Not vaulted" }).toMatchObject({ count: 0 });

    expect((await site.open(`/projects/${promisedPool.id}`)).status).toBe(200);
    await shown({ text: "/mo · Promised · Not vaulted" }).toMatchObject({ visible: true });
    await shown({ text: promiseNoticeText, exact: true }).toMatchObject({ visible: true });
    await shown({ text: "Points only", exact: true }).toMatchObject({ count: 0 });

    expect((await site.open(`/projects/${configuredPool.id}`)).status).toBe(200);
    await shown({ text: "Points only", exact: true }).toMatchObject({ visible: true });
    await shown({ text: promiseNoticeText, exact: true }).toMatchObject({ count: 0 });
  });

  // spec/frontend/projections.md, "Listings tag a positive current amount as Vaulted, Promised or Configured, and say when it is not vaulted"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/vaultSnapshots.md, "The first finalized read of each UTC month is recorded once per vault and never changes"
  it("a pool whose registered vault held this month's", async () => {
    const funded = pool("j4-pool-vaulted", 1444, "50000000", "$50", { reward: { chain: "base" } });
    await list(funded);
    await vaulted(funded);

    expect((await site.open("/")).status).toBe(200);
    const card = named("link", nameOf(funded), { exact: false, within: projects });
    await shown(card).toMatchObject({ count: 1, visible: true, href: `/projects/${funded.id}` });
    const text = await textOf(card);
    expect(["$50", "Vaulted", "Not vaulted", "Configured", "Promised", "Points only"].filter((part) => text.includes(part))).toEqual(["$50", "Vaulted"]);

    await opened("/sponsors", "Fund a project");
    await shown({ text: "$50 monthly · in the vault" }).toMatchObject({ visible: true });

    expect((await site.open(`/projects/${funded.id}`)).status).toBe(200);
    await shown({ text: "Chain: Base", exact: false }).toMatchObject({ visible: true });
  });
});

const capped = pool("j4-capped", 1442, "300000000", "$300", { slopbot: { intakeCap: 2, wantedIssues: true } });
const belowCap = pool("j4-below-cap", 1443, "300000000", "$300", { slopbot: { intakeCap: 5 } });
const backlog = pool("j4-backlog", 1446, "300000000", "$300");
const activeNoCap = pool("j4-active-no-cap", 1447, "300000000", "$300");
const wantedIssue = { number: 7, title: "Fix the build cache", url: `https://github.com/${steward.login}/${capped.id}/issues/7`, openPullRequests: 0 };

async function observed(project: Listed, openOutside: number, wanted: ReadonlyArray<typeof wantedIssue> | null, waitingOutside = 0, at: string | null = null) {
  const now = at ?? new Date().toISOString();
  const label = wanted === null ? null : wantedLabelName;
  await site.sql(
    "INSERT OR REPLACE INTO repository_merge_activity(project_id,repository,observed_at,attempted_at,failure,last_merged_at,waiting_outside,waiting_capped,merged_outside_30d,median_merge_hours,open_outside,open_outside_capped,wanted_label,wanted_issues,wanted_label_ready) VALUES(?,?,?,?,NULL,?,?,0,1,30,?,0,?,?,?)",
    project.id,
    `${steward.login}/${project.id}`,
    now,
    now,
    now,
    waitingOutside,
    openOutside,
    label,
    wanted === null ? null : JSON.stringify(wanted),
    label,
  );
}

// spec/backend/intakeCap.md, "Story: Pause new contributors while the review queue is full"; spec/frontend/views.md, "Story: Read a project's rewards and activity at a glance"
describe("Pause new contributors while the review queue is full", () => {
  // spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
  it("a project at its intake cap is left out of Home and", async () => {
    for (const project of [capped, belowCap]) await list(project);
    for (const project of [capped, belowCap]) await vaulted(project);
    await observed(capped, 2, [wantedIssue]);
    await observed(belowCap, 2, null);

    expect((await site.open("/")).status).toBe(200);
    const listedCard = (project: Listed) => named("link", nameOf(project), { exact: false, within: projects });
    await shown(listedCard(belowCap)).toMatchObject({ count: 1, visible: true });
    await shown(listedCard(capped)).toMatchObject({ count: 0 });

    await opened("/sponsors", "Fund a project");
    await shown(named("link", nameOf(belowCap), { exact: false })).toMatchObject({ visible: true, href: `/projects/${belowCap.id}/funding` });
    await shown(named("link", nameOf(capped), { exact: false })).toMatchObject({ count: 0 });

    expect((await site.open(`/projects/${capped.id}`)).status).toBe(200);
    await shown({ text: pausedNotice, exact: true }).toMatchObject({ visible: true });
    const work = named("region", "Suggested work");
    await shown(named("link", wantedIssue.title, { exact: false, within: work })).toMatchObject({ visible: true, href: wantedIssue.url });
  });
});

// spec/backend/wantedItems.md, "Story: Find the wanted work of a project"; spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
it("opens a shared wanted item link even when its item is past the first ten", async () => {
  const project: Listed = { id: "j4-wanted-link", tier: "community", repositoryId: 1453 };
  const path = `/projects/${project.id}`;
  const title = "Document the offline build";
  const description = "Explain how to build the project without network access.";
  await list(project);
  for (let number = 1; number <= 11; number++) {
    await site.sql(
      "INSERT INTO wanted_items(project_id,number,repository,title,description,state,created_at,created_by) VALUES(?,?,?,?,?,'open',?,?)",
      project.id,
      number,
      `${steward.login}/${project.id}`,
      number === 1 ? title : `Improve build pipeline step ${number}`,
      number === 1 ? description : "Update the relevant build step and its tests.",
      new Date(Date.UTC(2026, 10, number)).toISOString(),
      String(steward.id),
    );
  }
  const target = { text: title, exact: true };
  const details = { text: description, exact: true };
  const showAll = named("button", "Show all 11");
  await site.view(1280, readingHeight, false);
  await opened(path, nameOf(project));
  await shown(showAll).toMatchObject({ visible: true });
  await shown(target).toMatchObject({ count: 0 });
  await site.click(showAll);
  await site.click(target);
  await shown(details).toMatchObject({ visible: true });

  const linked = `${path}#wanted-1`;
  const wantedList = await site.fetch("GET", `/api/v1/projects/${project.id}/wanted`);
  expect(wantedList.status).toBe(200);
  const body: unknown = wantedList.body;
  const items: readonly unknown[] =
    typeof body === "object" && body !== null && "items" in body && Array.isArray(body.items) ? body.items : [];
  const canonicalLink = `${new URL(await site.where()).origin}${linked}`;
  expect(items.some((item) => typeof item === "object" && item !== null
    && "number" in item && item.number === 1 && "link" in item && item.link === canonicalLink)).toBe(true);
  await opened("/how-it-works", "How Slop works");
  await opened(linked, nameOf(project));
  await shown(details).toMatchObject({ visible: true });
  await expect.poll(async () => {
    const box = await site.box(details);
    return box !== null && box.top >= headerClearance && box.bottom < readingHeight;
  }, { timeout: journeyMs }).toBe(true);
});

const zetaRepository = `${steward.login}/j4-wanted-zeta`;
const alphaRepository = `${steward.login}/j4-wanted-alpha`;
const goneRepository = `${steward.login}/j4-wanted-gone`;
const movedRepository = { id: `${steward.login}/j4-wanted-old`, path: `${steward.login}/j4-wanted-moved` };
const twoRepositories = pool("j4-wanted", 1448, "300000000", "$300", { slopbot: { wantedIssues: true }, repositories: [zetaRepository, movedRepository, alphaRepository] });
const wantedOf = (repository: string, number: number, title: string) => ({ number, title, url: `https://github.com/${repository}/issues/${number}`, openPullRequests: 0 });

async function observedRepository(project: Listed, repository: string, wanted: ReadonlyArray<typeof wantedIssue>) {
  const now = new Date().toISOString();
  await site.sql(
    "INSERT OR REPLACE INTO repository_merge_activity(project_id,repository,observed_at,attempted_at,failure,last_merged_at,waiting_outside,waiting_capped,merged_outside_30d,median_merge_hours,open_outside,open_outside_capped,wanted_label,wanted_issues,wanted_label_ready) VALUES(?,?,?,?,NULL,?,0,0,1,30,0,0,?,?,?)",
    project.id,
    repository,
    now,
    now,
    now,
    wantedLabelName,
    JSON.stringify(wanted),
    wantedLabelName,
  );
}

// spec/frontend/views.md, "Story: Read a project's rewards and activity at a glance"
describe("List a project's wanted issues in its repository order", () => {
  // spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
  it("lists wanted issues in registry order, a moved repository's included, a removed one's left out", async () => {
    await list(twoRepositories);
    await observedRepository(twoRepositories, alphaRepository, [wantedOf(alphaRepository, 4, "Fix the alpha cache")]);
    await observedRepository(twoRepositories, zetaRepository, [wantedOf(zetaRepository, 3, "Fix the zeta cache")]);
    await observedRepository(twoRepositories, goneRepository, [wantedOf(goneRepository, 5, "Fix the removed cache")]);
    await observedRepository(twoRepositories, movedRepository.path, [wantedOf(movedRepository.path, 6, "Fix the moved cache")]);

    expect((await site.open(`/projects/${twoRepositories.id}`)).status).toBe(200);
    const work = named("region", "Suggested work");
    await shown(named("link", "Fix the alpha cache", { exact: false, within: work })).toMatchObject({ visible: true });
    const text = await textOf(work);
    const listed = ["Fix the zeta cache", "Fix the moved cache", "Fix the alpha cache", "Fix the removed cache"].filter((title) => text.includes(title)).sort((a, b) => text.indexOf(a) - text.indexOf(b));
    expect(listed).toEqual(["Fix the zeta cache", "Fix the moved cache", "Fix the alpha cache"]);
  });
});

const charter = pool("charter", 1451, "300000000", "$300");
const noFeed = pool("j4-no-feed", 1452, "300000000", "$300");
const bluesky = "public.api.bsky.app";
const conversation = named("region", "Conversation");
const sessionPath = "/api/v1/bluesky/session";
const visitor = { handle: "visitor.example", did: "did:plc:visitor" } as const;

async function askedFeedOrSession() {
  return (await site.sent()).filter((sent) => sent.path === sessionPath || sent.path.startsWith("/api/v1/project-feed/")).map((sent) => sent.path);
}

// spec/frontend/projectFeed.md, "Story: See a project's public conversation on its page"; spec/backend/projectFeed.md, "Story: Follow a project's public conversation from its page"
describe("See a project's public conversation on its page", () => {
  // spec/frontend/projectFeed.md, "The feed section shows only for a listed project whose read succeeded with a post, and a project off the list is never asked for"; spec/backend/projectFeed.md, "A feed serves only a listed project that the public project read serves, and a failed Bluesky read serves nothing"; spec/backend/projectFeed.md, "Only a project on the feed list has a feed, and the list is empty"
  it("no project is on the feed list, so Charter's page and every other page show no conversation and ask for no feed", async () => {
    for (const project of [charter, noFeed]) await list(project);
    await site.allow(`^404 GET /api/v1/project-feed/(?:${charter.id}|${noFeed.id})$`);
    const work = named("region", "Suggested work");

    for (const project of [charter, noFeed]) {
      expect((await site.open(`/projects/${project.id}`)).status).toBe(200);
      await shown(work).toMatchObject({ visible: true });
      await shown(conversation).toMatchObject({ count: 0 });
      await shown({ text: "Follow on Bluesky" }).toMatchObject({ count: 0 });
    }
    await accessible();
    expect(await askedFeedOrSession()).toEqual([]);
    expect(await site.asked(bluesky)).toHaveLength(0);
    expect((await site.fetch("GET", `/api/v1/project-feed/${charter.id}`)).status).toBe(404);
    expect((await site.fetch("GET", `/api/v1/project-feed/${noFeed.id}`)).status).toBe(404);
    expect(await site.asked(bluesky)).toHaveLength(0);
  });
});

// spec/frontend/projectFeed.md, "Story: Reply to a project's post without leaving its page"; spec/backend/blueskyReply.md, "Story: Reply to a project's post from its page"
describe("Reply to a project's post without leaving its page", () => {
  // spec/frontend/projectFeed.md, "Sign-in is offered only while replying is on and the visitor is signed out, and an off feature leaves the section as before"
  it("no project is on the feed list, so Charter's page offers no Bluesky sign-in or reply even to a signed-in visitor back from a connected sign-in", async () => {
    await list(charter);
    await site.fail("GET", sessionPath, 200, visitor);

    expect((await site.open(`/projects/${charter.id}?bluesky=connected#conversation`)).status).toBe(200);
    await shown(named("region", "Suggested work")).toMatchObject({ visible: true });
    await shown(conversation).toMatchObject({ count: 0 });
    await shown(named("button", "Sign in with Bluesky to reply here")).toMatchObject({ count: 0 });
    await shown(named("textbox", "Your handle, to reply here")).toMatchObject({ count: 0 });
    await shown({ text: `Signed in to Bluesky as @${visitor.handle}` }).toMatchObject({ count: 0 });
    expect(await askedFeedOrSession()).toEqual([]);
    expect(await site.asked(bluesky)).toHaveLength(0);
  });
});

// spec/backend/backlogRule.md, "Story: Keep the lists to projects whose maintainers are keeping up"
describe("Backlog rule on Home and /sponsors", () => {
  // spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"
  it("hides an over-limit project on Home and /sponsors", async () => {
    for (const project of [backlog, activeNoCap]) await list(project);
    for (const project of [backlog, activeNoCap]) await vaulted(project);
    await site.clock("2026-12-02T00:00:00.000Z");
    await observed(backlog, 0, null, 50, "2026-12-02T00:00:00.000Z");
    await observed(activeNoCap, 2, null, 0, "2026-12-02T00:00:00.000Z");

    expect((await site.open("/")).status).toBe(200);
    const listedCard = (project: Listed) => named("link", nameOf(project), { exact: false, within: projects });
    await shown(listedCard(activeNoCap)).toMatchObject({ count: 1, visible: true });
    await shown(listedCard(backlog)).toMatchObject({ count: 0 });

    await opened("/sponsors", "Fund a project");
    await shown(named("link", nameOf(activeNoCap), { exact: false })).toMatchObject({ visible: true, href: `/projects/${activeNoCap.id}/funding` });
    await shown(named("link", nameOf(backlog), { exact: false })).toMatchObject({ count: 0 });

    expect((await site.open(`/projects/${backlog.id}`)).status).toBe(200);
    await shown({ text: overLimitNotice, exact: true }).toMatchObject({ visible: true });
  });
});

// spec/frontend/views.md, "Story: Read the sponsor statistics without mistaking them for scores"
describe("Sponsor merge-rate tables", () => {
  // spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"; spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"; spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
  it("shows model and client rates and switches months", async () => {
    const project = pool("j4-stats", 1490, "50000000", "$50");
    await list(project);
    const repository = `${steward.login}/${project.id}`;
    const repoNodeId = `R_${project.repositoryId}`;
    const from = "2026-10-31T00:00:00.000Z";
    const to = "2026-12-05T00:00:00.000Z";
    const outcome = (id: string, number: number, state: "open" | "merged" | "closed", openedAt: string, outcomeAt: string | null, models: ReadonlyArray<string>, clients: ReadonlyArray<string>, signed: boolean) => ({
      id,
      repository,
      number,
      state,
      openedAt,
      outcomeAt,
      actorId: `U_${steward.login}`,
      models,
      clients,
      signed,
    });
    const pullRequestOutcomes = [
      outcome("PR_01", 1, "merged", "2026-12-01T10:00:00.000Z", "2026-12-02T10:00:00.000Z", ["anthropic/claude-opus-4-5"], ["claude-code"], true),
      outcome("PR_02", 2, "merged", "2026-12-01T11:00:00.000Z", "2026-12-02T11:00:00.000Z", ["anthropic/claude-opus-4-5"], ["claude-code"], false),
      outcome("PR_03", 3, "merged", "2026-12-01T12:00:00.000Z", "2026-12-02T12:00:00.000Z", ["anthropic/claude-opus-4-5"], ["claude-code"], false),
      outcome("PR_04", 4, "merged", "2026-12-01T13:00:00.000Z", "2026-12-02T13:00:00.000Z", ["anthropic/claude-opus-4-5"], ["claude-code"], false),
      outcome("PR_05", 5, "closed", "2026-12-01T14:00:00.000Z", "2026-12-03T10:00:00.000Z", ["anthropic/claude-opus-4-5"], ["claude-code"], false),
      outcome("PR_06", 6, "closed", "2026-12-01T15:00:00.000Z", "2026-12-03T11:00:00.000Z", ["anthropic/claude-opus-4-5"], ["claude-code"], false),
      outcome("PR_07", 7, "open", "2026-12-04T10:00:00.000Z", null, ["anthropic/claude-opus-4-5"], ["claude-code"], false),
      outcome("PR_08", 8, "merged", "2026-12-01T16:00:00.000Z", "2026-12-03T12:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_09", 9, "merged", "2026-12-01T17:00:00.000Z", "2026-12-03T13:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_10", 10, "closed", "2026-12-01T18:00:00.000Z", "2026-12-03T14:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_11", 11, "closed", "2026-12-01T19:00:00.000Z", "2026-12-03T15:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_12", 12, "merged", "2026-11-10T10:00:00.000Z", "2026-11-12T10:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_13", 13, "merged", "2026-11-11T10:00:00.000Z", "2026-11-13T10:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_14", 14, "merged", "2026-11-12T10:00:00.000Z", "2026-11-14T10:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_15", 15, "closed", "2026-11-13T10:00:00.000Z", "2026-11-15T10:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
      outcome("PR_16", 16, "closed", "2026-11-14T10:00:00.000Z", "2026-11-16T10:00:00.000Z", ["openai/gpt-5"], ["codex"], false),
    ];
    const openWorkItem = {
      id: "PR_07",
      kind: "pull-request",
      number: 7,
      title: "Open PR",
      url: `https://github.com/${repository}/pull/7`,
      repository,
      author: { id: `U_${steward.login}`, login: steward.login, avatarUrl: `https://avatars.githubusercontent.com/u/${steward.id}`, url: `https://github.com/${steward.login}`, kind: "User" },
      createdAt: "2026-12-04T10:00:00.000Z",
      updatedAt: "2026-12-04T10:00:00.000Z",
      labels: [],
      priority: "normal",
      actionability: "actionable",
      isDraft: false,
      filesAvailable: true,
      reviewDecision: null,
      activeReviewRequestCount: 0,
      commentCount: 0,
      claim: { status: "unclaimed", source: "none", kind: null, actors: [], claimedAt: null },
      selection: { status: "candidate", reasons: [] },
      evidence: { status: "missing", points: 0, maxPoints: 6, categories: [] },
      model: { status: "complete", identifiers: ["anthropic/claude-opus-4-5"], machineMarkerCount: 0, invalidMarkerCount: 0, eligibleSourceCount: 1, validSourceCount: 1, missingSourceCount: 0, invalidSourceCount: 0, humanOnlySourceCount: 0, provenance: "self-reported" },
    };
    const snapshot = {
      schemaVersion,
      repository,
      repositories: [{ id: repository, owner: steward.login, name: project.id, displayName: repository, githubUrl: `https://github.com/${repository}`, description: "Build tooling.", integrationBranch: "main", projectId: project.id, role: "primary" }],
      ruleVersion,
      generatedAt: to,
      sourceUpdatedAt: "2026-12-04T10:00:00.000Z",
      stale: false,
      window: { days: scoreWindowDays, from, to },
      methodology: leaderboardMethodology,
      source: {
        provider: "github-graphql",
        fetchedAt: to,
        cutoffAt: to,
        repositoryId: repoNodeId,
        repositories: [{ id: repository, repositoryId: repoNodeId }],
        requestCount: 1,
        searchSliceCount: 1,
        rateLimit: { cost: 1, limit: 5000, remaining: 4999, resetAt: "2026-12-05T01:00:00.000Z" },
        counts: { mergedPullRequests: 9, detailedMergedPullRequests: 0, closedUnmergedPullRequests: 6, closedIssues: 0, detailedClosedIssues: 0, resolvedIssues: 0, openIssues: 0, openPullRequests: 1 },
        verificationWindow: { days: verificationWindowDays, from, to },
        evidenceVerification: { status: "complete", sourceCount: 0, artifactCount: 0, maxSources: 64, maxArtifacts: 64 },
      },
      leaders: [],
      ledger: [],
      paymentReviewBasisOmitted: { policy: paymentReviewPolicy, effectiveAt: paymentReviewPolicyAt, reason: paymentReviewBasisOmittedReason },
      opportunities: [],
      attributions: [],
      invalidAttributionMarkers: [],
      attributionCoverage: { status: "missing", eligibleSourceCount: 0, validSourceCount: 0, missingSourceCount: 0, invalidSourceCount: 0, humanOnlySourceCount: 0 },
      workQueue: { issues: [], pullRequests: [openWorkItem] },
      pullRequestOutcomes,
    };
    await site.clock(to);
    await site.serve("/data/leaderboard.json", 200, snapshot);

    await opened("/sponsors", "Fund a project");
    const modelTable = { label: "Merge rate by model for December 2026" } satisfies Target;
    const clientTable = { label: "Merge rate by client for December 2026" } satisfies Target;
    await shown(modelTable).toMatchObject({ visible: true });
    await shown(clientTable).toMatchObject({ visible: true });
    await shown({ text: "anthropic/claude-opus-4.5", within: modelTable }).toMatchObject({ visible: true });
    await shown({ text: "67% (n=6)", within: modelTable }).toMatchObject({ visible: true });
    await shown({ text: "openai/gpt-5", within: modelTable }).toMatchObject({ count: 0 });
    await shown({ text: "claude-code", within: clientTable }).toMatchObject({ visible: true });
    await shown({ text: "67% (n=6)", within: clientTable }).toMatchObject({ visible: true });
    await shown({ text: "codex", within: clientTable }).toMatchObject({ count: 0 });
    await accessible();

    await site.select(named("combobox", "Month"), "November 2026");
    const novModelTable = { label: "Merge rate by model for November 2026" } satisfies Target;
    const novClientTable = { label: "Merge rate by client for November 2026" } satisfies Target;
    await shown(novModelTable).toMatchObject({ visible: true });
    await shown(novClientTable).toMatchObject({ visible: true });
    await shown({ text: "openai/gpt-5", within: novModelTable }).toMatchObject({ visible: true });
    await shown({ text: "60% (n=5)", within: novModelTable }).toMatchObject({ visible: true });
    await shown({ text: "anthropic/claude-opus-4.5", within: novModelTable }).toMatchObject({ count: 0 });
    await shown({ text: "codex", within: novClientTable }).toMatchObject({ visible: true });
    await shown({ text: "60% (n=5)", within: novClientTable }).toMatchObject({ visible: true });
    await accessible();
  });
});


// spec/frontend/recordPages.md, "Story: Find the pools with money this month and learn what an unverified authority asks of its owner"
describe("Find the pools with money this month and learn what", () => {
  // spec/frontend/recordPages.md, "The record lists the open pools Funded this month first, then every other registered project"; spec/frontend/recordPages.md, "An unverified authority links to what it means and the step its owner takes"; spec/frontend/poolListing.md, "A monthly pool is listed only in a month its vaults fund, and a funding read that cannot be used lists it on its amount"
  it("/record lists the open pools its vaults fund before a", async () => {
    const funded = pool("j4-record-funded", 1471, "50000000", "$50");
    const pledged = pool("j4-record-pledged", 1472, "500000000", "$500");
    const promised = pool("j4-record-promise", 1473, "250000000", "$250", { reward: { honorSystem: true } });
    for (const project of [funded, pledged, promised]) await list(project);
    await vaulted(funded);
    const recorded = (id: string, capDisplay: string, authority: string) => ({ id, name: `Record ${id}`, status: "active", kind: "monthly-pool", capDisplay, chain: "ethereum", authority, repository: `https://github.com/${steward.login}/${id}`, prize: null });
    const projects = [
      recorded(pledged.id, "$500", "verified"),
      recorded(funded.id, "$50", "unverified"),
      recorded(promised.id, "$250", "unverified"),
      recorded("j4-record-gone", "$900", "unverified"),
    ];
    await site.serve("/data/record.json", 200, {
      builtAt: "2026-12-05T09:00:00.000Z",
      money: { transfers: 0, paidUsdc: 0, allocatedUsdc: 0, unclaimedUsdc: 0, platformFeeCollected: false, pools: [] },
      projects,
      proposal: { projectId: funded.id, cycleId: "2026-11", status: "proposed", allocations: 0, capUsdc: 50, approvedUsdc: 0, generatedAt: "2026-12-01T00:00:00.000Z" },
    });
    const first = named("region", "Funded this month");
    const rest = named("region", "Every other registered project");
    const unread = { text: "This month's vault funding could not be read, so no project is listed as funded." } satisfies Target;
    const names = async (table: Target) => {
      const text = await textOf(table);
      return projects.map(({ name }) => name).filter((name) => text.includes(name));
    };

    await opened("/record", "Slop Cash, by the public record.");
    await shown(first).toMatchObject({ visible: true });
    expect(await names(first)).toEqual([`Record ${funded.id}`]);
    expect(await names(rest)).toEqual([`Record ${pledged.id}`, `Record ${promised.id}`, "Record j4-record-gone"]);
    expect((await site.box(first))?.top).toBeLessThan((await site.box(rest))?.top ?? Number.NEGATIVE_INFINITY);
    await shown(unread).toMatchObject({ count: 0 });

    await shown(named("link", "authority unverified", { within: rest })).toMatchObject({ count: 2, href: "#authority-unverified" });
    await shown(named("link", "authority unverified", { within: first })).toMatchObject({ count: 1 });
    await shown(named("link", "authority verified")).toMatchObject({ count: 0 });
    await site.click(named("link", "authority unverified", { within: first }));
    await at("/record#authority-unverified");
    await shown(named("link", "open an issue")).toMatchObject({ visible: true, href: "https://github.com/SlopDotCash/slopdotcash/issues/new" });
    await shown(named("link", "Slop's own")).toMatchObject({ visible: true, href: "https://github.com/SlopDotCash/slopdotcash/blob/02f468b9888e16903c682789d2efd5ff7627b644/.github/slop-project.json" });
    await accessible();

    await site.allow("^503 GET /api/v1/pool-funding$", "^console Failed to load resource: the server responded with a status of 503");
    await site.fail("GET", "/api/v1/pool-funding", 503, { error: "unavailable", message: "Pool funding is unavailable." });
    await opened("/record", "Slop Cash, by the public record.");
    await shown(unread).toMatchObject({ visible: true });
    await shown(first).toMatchObject({ count: 0 });
    expect(await names(rest)).toEqual(projects.map(({ name }) => name));
    await site.unfail("GET", "/api/v1/pool-funding");
    await site.unserve("/data/record.json");
  });
});

// spec/frontend/registry.md, "Story: Keep browsing on the last published registry when the live read fails"
describe("Keep browsing on the last published registry when", () => {
  // spec/frontend/registry.md, "A failed live registry read installs the last published registry labelled stale with its sync time, and both failing shows the error"; spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
  it("/sponsors whose live registry read times out with no", async () => {
    await site.allow("^failed GET /api/v1/projects ");
    await site.hold("GET", "/api/v1/projects");
    expect((await site.open("/sponsors")).status).toBe(200);
    await shown({ text: "Projects unavailable" }).toMatchObject({ visible: true });
    await shown(heading("Projects are unavailable")).toMatchObject({ visible: true });
    await shown(heading("Fund a project")).toMatchObject({ count: 0 });
    await shown(named("link", "Slop home")).toMatchObject({ visible: true, href: "/" });
    await shown(named("link", "GitHub")).toMatchObject({ visible: true });
    await at("/sponsors");
    expect((await site.layout()).mains).toBe(1);

    await site.release("GET", "/api/v1/projects");
    await site.click(named("button", "Try again"));
    await shown(heading("Fund a project")).toMatchObject({ visible: true });
    await shown({ text: "Projects unavailable" }).toMatchObject({ count: 0 });
    await at("/sponsors");
  });

  // spec/frontend/registry.md, "A failed live registry read installs the last published registry labelled stale with its sync time, and both failing shows the error"; spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
  it("a failed live registry read lists the last published", async () => {
    const cached = pool("j4-cached", 1445, "75000000", "$75");
    await list(cached);
    await vaulted(cached);
    const syncedAt = "2026-10-16T12:00:00.000Z";
    const notice = { label: "Project data status" } satisfies Target;
    const listedCard = named("link", nameOf(cached), { exact: false, within: projects });
    await site.allow("^503 GET /api/v1/projects$", "^console Failed to load resource: the server responded with a status of 503");
    await site.fail("GET", "/api/v1/projects", 503, { error: "unavailable", message: "The project registry is unavailable." });
    const [stored] = (await site.sql("SELECT manifest FROM projects WHERE id = ?", cached.id)) as ReadonlyArray<{ readonly manifest: string }>;
    await site.serve("/data/project-registry.json", 200, { schemaVersion: "1", syncedAt, projects: [JSON.parse(stored?.manifest ?? "null") as unknown] });

    expect((await site.open("/")).status).toBe(200);
    await shown(notice).toMatchObject({ visible: true, text: expect.stringContaining(`Projects stale · ${formatDateTime(syncedAt)}`) as unknown });
    await shown(named("button", "Try again", { within: notice })).toMatchObject({ visible: true });
    await shown(listedCard).toMatchObject({ count: 1, visible: true, href: `/projects/${cached.id}` });
    await shown(heading("Projects are unavailable")).toMatchObject({ count: 0 });
    await accessible();

    expect((await site.open(`/projects/${cached.id}`)).status).toBe(200);
    await shown(named("heading", nameOf(cached), { level: 1, exact: false })).toMatchObject({ visible: true });
    await shown(notice).toMatchObject({ visible: true });

    expect((await site.open(`/projects/${cached.id}/manage`)).status).toBe(200);
    await shown(heading("Projects are unavailable")).toMatchObject({ visible: true });
    await shown({ text: "This page needs current project data." }).toMatchObject({ visible: true });
    await shown(notice).toMatchObject({ count: 0 });

    expect((await site.open("/account")).status).toBe(200);
    await shown(heading("Settings")).toMatchObject({ visible: true });
    await shown(notice).toMatchObject({ count: 0 });

    expect((await site.open("/")).status).toBe(200);
    await shown(notice).toMatchObject({ visible: true });
    await site.unfail("GET", "/api/v1/projects");
    await site.click(named("button", "Try again", { within: notice }));
    await shown(notice).toMatchObject({ count: 0 });
    await shown(listedCard).toMatchObject({ count: 1, visible: true });
    await site.unserve("/data/project-registry.json");
  });
});

// spec/backend/submissionFeeTerms.md, "Story: Every part reads the same published fee terms"; spec/settlement/maintainerShare.md, "Story: Take the maintainer share out of the monthly amount"; spec/security/reportDeposit.md, "Story: Hold a private report until its refundable deposit is recorded"
describe("Every part reads the same published fee terms", () => {
  // spec/settlement/maintainerShare.md, "The share is a floor of the monthly amount and is split by decisions with ties to the lower account"; spec/settlement/maintainerShare.md, "A change starts with the next UTC month, and a month is proposed only from a complete read"; spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"; spec/security/reportDeposit.md, "A paid deposit is sent back on a first response and kept only after a keeping close stood seven days"
  it("How it works answers whether maintainers are paid", async () => {
    await opened("/how-it-works#faq", "How Slop works");
    const faq = named("region", "Questions");
    for (const question of ["Can maintainers be paid?", "Is there a fee to open a pull request?", "Is there a deposit to file a security report?", "What is a Point worth?", "Who decides how big my work is?", "How do I receive an award?"])
      await shown(named("heading", question, { level: 3, within: faq })).toMatchObject({ visible: true });
    const answers = [
      "when a project sets a maintainer share",
      "up to 30% of the monthly amount",
      "a close counts the same as a merge",
      "starts with the next UTC month",
      "the whole amount stays with contributors",
      "Only on a project whose owner turned on the refundable submission fee",
      "2 USDC on Base or Solana, or 2 USDG on Robinhood Chain",
      "in SLOP on Robinhood Chain at half",
      "a merge sends it back, and so do 14 days without a maintainer decision",
      "closed without a merge for 7 days",
      "never closed for that reason",
      "The report is stored at once and screened once the deposit is recorded",
      "A report is never closed or deleted for an unpaid deposit.",
      "divided by all Points on that project in that UTC month",
      "The 2% fee comes off the share.",
      "Slop does not convert it or give it a dollar value",
      "Slopbot sizes each merged pull request",
      "then press Authorize on the award in",
      "it never lapses for a missing wallet",
    ];
    for (const answer of answers) await shown({ text: answer, within: faq }).toMatchObject({ visible: true });
  });
});

const ledger = named("region", "Burn ledger");
const purchaseTx = `0x${"d1".repeat(32)}`;
const burnTx = `0x${"f1".repeat(32)}`;
const slopToken = "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae";
const usdgToken = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const baseUsdcToken = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const bridgeOrder = `0x${"ab".repeat(32)}`;

async function journaled(kind: "bridge" | "buyback" | "burn", id: string, token: string, amountIn: string, amountOut: string, tx: string) {
  const now = new Date().toISOString();
  const bridge = kind === "bridge";
  await site.sql(
    "INSERT INTO fee_conversions(kind,id,run_id,network,mode,fee_wallet,token,target_token,amount_in,route,min_amount_out,quote,tx_id,raw_tx,expires_at,amount_out,state,created_at,updated_at,submitted_at,finalized_at) VALUES(?,?,'ledger-run-1',?,'live',?,?,?,?,NULL,?,?,?,'SIGNED-LEDGER-SECRET',1,?,'finalized',?,?,?,?)",
    kind, id, bridge ? "base" : "robinhood", `0x${"a".repeat(40)}`, token, bridge ? usdgToken : slopToken, amountIn, amountOut, bridge ? JSON.stringify({ orderId: bridgeOrder, takeAmount: "22500000" }) : "{}", tx, amountOut, now, now, now, now,
  );
}

// spec/fees/feeReport.md, "Story: Publish the burn ledger"; spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"
describe("Publish the burn ledger", () => {
  // spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"; spec/fees/feeReport.md, "Anyone reads the burn ledger, and it holds only live, finalized buyback sends and no private field"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
  it("/buyback lists each purchase and burn once final", async () => {
    await opened("/buyback", "SLOP buyback");
    await shown({ text: "Nothing has been bought or burned yet.", within: ledger }).toMatchObject({ visible: true });
    await journaled("bridge", "ledger-bridge-1", baseUsdcToken, "25000000", "25000000", `0x${"b1".repeat(32)}`);
    await journaled("buyback", "ledger-buyback-1", usdgToken, "250000000", "5000000000000000000000", purchaseTx);
    await journaled("burn", "ledger-burn-1", slopToken, "2500000000000000000000", "2500000000000000000000", burnTx);
    await opened("/buyback", "SLOP buyback");
    for (const text of ["5,000 SLOP", "2,500 SLOP", "250 USDG", "From Base: 25 USDC in transit", `Order ${bridgeOrder.slice(0, 10)}…${bridgeOrder.slice(-8)}`])
      await shown({ text, within: ledger }).toMatchObject({ visible: true });
    for (const tx of [purchaseTx, burnTx])
      await shown(named("link", `${tx.slice(0, 10)}…${tx.slice(-8)}`, { within: ledger })).toMatchObject({ visible: true, href: `https://robinhoodchain.blockscout.com/tx/${tx}` });
    expect(await textOf(ledger)).not.toContain("SIGNED-LEDGER-SECRET");
    for (const text of ["SLOP in the fee wallet", "Unavailable"])
      await shown({ text, exact: true, within: ledger }).toMatchObject({ visible: true });

    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 60_000).toISOString();
    await site.sql("INSERT INTO fee_converter_locks (network, run_id, expires_at) VALUES ('robinhood', 'ledger-arrival', ?)", expires);
    await site.sql(
      "INSERT INTO fee_bridge_outcomes (bridge_id, source_network, order_id, outcome, token, amount, evidence_network, evidence_block, evidence_block_hash, run_id, observed_at) VALUES ('ledger-bridge-1', 'base', ?, 'arrived', ?, '22500000', 'robinhood', 1, ?, 'ledger-arrival', ?)",
      bridgeOrder, usdgToken, `0x${"e4".repeat(32)}`, now,
    );
    await opened("/buyback", "SLOP buyback");
    await shown({ text: "22.5 USDG", exact: true, within: ledger }).toMatchObject({ visible: true });
    await shown({ text: "25 USDG", exact: true, within: ledger }).toMatchObject({ count: 0 });

    const old = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await site.sql(
      `WITH RECURSIVE old_send(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM old_send WHERE n < 102)
       INSERT INTO fee_conversions(kind,id,run_id,network,mode,fee_wallet,token,target_token,amount_in,route,min_amount_out,quote,tx_id,raw_tx,expires_at,amount_out,state,created_at,updated_at,submitted_at,finalized_at)
       SELECT 'burn','older-burn-' || n,'ledger-run-1','robinhood','live',?,?,?,'1000000000000000000',NULL,NULL,'{}',printf('0x%064x',n),'SIGNED-LEDGER-SECRET',1,'1000000000000000000','finalized',?,?,?,? FROM old_send`,
      `0x${"a".repeat(40)}`, slopToken, slopToken, old, old, old, old,
    );
    await opened("/buyback", "SLOP buyback");
    const older = named("link", "Older transactions", { within: ledger });
    await shown(older).toMatchObject({ visible: true });
    await shown({ text: "2,602 SLOP", exact: true, within: ledger }).toMatchObject({ visible: true });
    const earliest = named("link", "0x00000000…00000001", { within: ledger });
    await shown(earliest).toMatchObject({ count: 0 });
    const lateTx = `0x${"a7".repeat(32)}`;
    await journaled("burn", "ledger-burn-late", slopToken, "7000000000000000000", "7000000000000000000", lateTx);
    await site.click(older);
    await shown(earliest).toMatchObject({ visible: true, href: `https://robinhoodchain.blockscout.com/tx/0x${"1".padStart(64, "0")}` });
    await shown(named("link", `${lateTx.slice(0, 10)}…${lateTx.slice(-8)}`, { within: ledger })).toMatchObject({ count: 0 });
    await shown({ text: "2,602 SLOP", exact: true, within: ledger }).toMatchObject({ visible: true });
    await shown({ text: "2,609 SLOP", exact: true, within: ledger }).toMatchObject({ count: 0 });
    await shown(older).toMatchObject({ count: 0 });
    await shown(named("link", "Newest transactions", { within: ledger })).toMatchObject({ visible: true, href: "/buyback" });
    await opened("/buyback", "SLOP buyback");
    await shown({ text: "2,609 SLOP", exact: true, within: ledger }).toMatchObject({ visible: true });
    await shown(named("link", `${lateTx.slice(0, 10)}…${lateTx.slice(-8)}`, { within: ledger })).toMatchObject({ visible: true });
    await accessible();
  }, journeyMs);
});

const recipient = { id: 2183, login: "octo-alloc" } as const;
const allocation = named("region", "Contributor allocation");
const allocationPath = "/contributor-allocation.json";

// spec/frontend/projections.md, "Story: See my contributor allocation on Payouts"
describe("See my contributor allocation on Payouts", () => {
  // spec/frontend/projections.md, "Payouts shows only the signed-in account's allocation row, and a failed read is unavailable, never absent"; spec/frontend/projections.md, "The row is Sent with a transfer, Unclaimed after the final batch, Scheduled with a timely wallet, and otherwise Awaiting wallet until the deadline and Unclaimed from it"
  it("a timed-out read is Allocation unavailable with", async () => {
    await site.clock(new Date().toISOString());
    await site.user(recipient.id, recipient.login);
    await site.allow(`^failed GET ${allocationPath} `);
    await site.hold("GET", allocationPath);
    await signIn(recipient.login, "/earnings");
    await shown({ text: "Allocation unavailable" }).toMatchObject({ visible: true });
    await shown(allocation).toMatchObject({ count: 0 });

    await site.release("GET", allocationPath);
    await site.click(named("button", "Retry", { exact: true }));
    await shown(allocation).toMatchObject({ visible: true });
    await shown({ text: "Allocation unavailable" }).toMatchObject({ count: 0 });
    const row = await textOf(allocation);
    expect(["1,536", "SLOP", "Awaiting wallet", "9,753", "Scheduled", "Sent"].filter((part) => row.includes(part))).toEqual(["1,536", "SLOP", "Awaiting wallet"]);
    await shown(named("link", "Add Robinhood Chain wallet", { within: allocation })).toMatchObject({ visible: true, href: "/account#wallets" });

    await site.clock("2027-02-08T16:59:45.000Z");
    expect((await site.open("/earnings")).status).toBe(200);
    await shown({ text: "Awaiting wallet", within: allocation }).toMatchObject({ visible: true });
    await shown({ text: "Unclaimed", exact: true, within: allocation }).toMatchObject({ visible: true });
    await shown({ text: "Awaiting wallet", within: allocation }).toMatchObject({ count: 0 });
    await shown(named("link", "Add Robinhood Chain wallet", { within: allocation })).toMatchObject({ count: 0 });
    const missed = await textOf(allocation);
    expect(["1,536", "SLOP", "Unclaimed", "Scheduled", "Sent"].filter((part) => missed.includes(part))).toEqual(["1,536", "SLOP", "Unclaimed"]);
  });
});

// spec/frontend/monthLock.md, "Story: Lock months from the owner's wallet"
describe("Lock months from the owner's wallet", () => {
  // spec/frontend/projections.md, "Slop's pages refuse a withdrawal below the promised amount"
  it("How it works answers whether the owner can take this", async () => {
    await opened("/how-it-works", "How Slop works");
    await shown(named("heading", "Can the owner take this month's pool back?", { level: 3 })).toMatchObject({ visible: true });
    await shown({ text: "the vault contract refuses to withdraw it" }).toMatchObject({ visible: true });
    await shown({ text: "Without a lock, Slop's pages refuse that withdrawal but the contract does not." }).toMatchObject({ visible: true });
  });
});

const account = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const payerAddress = account.address.toLowerCase();
const base = publishedTerms.networks.find((network) => network.network === "base-mainnet");
const robinhood = publishedTerms.networks.find((network) => network.network === "robinhood-mainnet");
if (base === undefined || robinhood === undefined) throw new Error("published terms name base-mainnet and robinhood-mainnet");
const usdc = base.tokens.find((token) => token.symbol === "USDC");
const slop = robinhood.tokens.find((token) => token.symbol === "SLOP");
if (usdc === undefined || slop === undefined) throw new Error("published terms name USDC and SLOP");
const repositoryId = "123456";
const pullNumber = 7;
const caseId = "sc_reportcase01";
const pullItem = submissionFeeItem(repositoryId, pullNumber) ?? "";
const reportItem = reportDepositItem(caseId) ?? "";
const stableMinor = "2000000";
const rate = "250";
const slopAmount = slopFeeBase(stableMinor, rate) ?? "";
const reportAmount = (395n * 10n ** 18n).toString();
const depositedTopic = toEventSelector("Deposited(uint256,bytes32,address,address,uint128,address)");
const depositAbi = parseAbi(["function deposit(bytes32 item, address token, uint128 amount, address keptTo) returns (uint256 id)", "function approve(address,uint256) returns (bool)"]);
const askedAt = "2026-11-20T10:00:00.000Z";
const pullAddress: PayAddress = { kind: "pullRequest", owner: "acme", repo: "widget", number: String(pullNumber) };
const reportAddress: PayAddress = { kind: "report", caseId };
const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  sessionStorage.clear();
});

const quantity = (value: bigint) => `0x${value.toString(16)}`;
const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;
const blockHash = (block: bigint) => `0x${block.toString(16).padStart(64, "b")}`;

function stableWay(overrides: Record<string, unknown> = {}) {
  return { network: base?.network, chainId: base?.chainId, contract: base?.contract, token: usdc?.address, symbol: "USDC", decimals: 6, amount: stableMinor, minimumAccepted: stableMinor, keptTo: publishedTerms.feeWallet, ...overrides };
}

function slopWay(amount: string, overrides: Record<string, unknown> = {}) {
  return { network: robinhood?.network, chainId: robinhood?.chainId, contract: robinhood?.contract, token: slop?.address, symbol: "SLOP", decimals: 18, amount, minimumAccepted: amount, keptTo: publishedTerms.burn, ...overrides };
}

function paid(network: string, token: string, amount: string, finalized: boolean) {
  return { at: "2026-11-20T11:00:00.000Z", network, depositId: 1, token, amount, transaction: `0x${"a".repeat(64)}`, finalized };
}

function pullRecord(due: ReadonlyArray<unknown>, settled: Record<string, unknown> = {}) {
  return { schema: "slop-submission-fee-item-v1", repositoryId: Number(repositoryId), pullNumber, projectId: "demo", item: pullItem, stableMinor, askedAt, due, paid: null, outcome: null, outcomeAt: null, resolveTransaction: null, ...settled };
}

function reportRecord(due: ReadonlyArray<unknown>, settled: Record<string, unknown> = {}) {
  return { schema: "slop-report-deposit-v1", caseId, item: reportItem, askedAt, due, paid: null, outcome: null, outcomeReason: null, outcomeAt: null, resolveTransaction: null, ...settled };
}

const registry = { schemaVersion: "1", projects: [{ id: "demo", name: "Demo", slug: "demo", status: "active", listingTier: "listed", authority: { repositoryId }, repositories: [{ id: "acme/widget", aliases: [] }] }] };

interface Api {
  item: unknown;
  report: unknown;
  standing: unknown;
  rate: unknown;
  reads: string[];
}

function api(state: Partial<Api> = {}) {
  const held: Api = { item: undefined, report: undefined, standing: undefined, rate: { schema: "slop-submission-fee-rate-v1", slopShareBps: 5000, rate: { effectiveAt: askedAt, slopPerUsd: rate }, previous: null }, reads: [], ...state };
  const answer = (body: unknown) => (body === undefined ? new Response(null, { status: 404 }) : body === "down" ? new Response(null, { status: 503 }) : Response.json(body));
  const fetch: typeof globalThis.fetch = (input) => {
    const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
    held.reads.push(path);
    if (path === "/api/v1/projects") return Promise.resolve(Response.json(registry));
    if (path === `/api/v1/submission-fee/items/${repositoryId}/${pullNumber}`) return Promise.resolve(answer(held.item));
    if (path === `/api/v1/submission-fee/reports/${caseId}`) return Promise.resolve(answer(held.report));
    if (path === "/api/v1/submission-fee/rate") return Promise.resolve(answer(held.rate));
    if (path === STANDING_DEPOSIT_API) return Promise.resolve(answer(held.standing));
    return Promise.resolve(new Response(null, { status: 404 }));
  };
  return { held, fetch };
}

interface Mined {
  readonly hash: string;
  readonly from: string;
  readonly to: string;
  readonly input: string;
  readonly block: bigint;
  readonly logs: ReadonlyArray<{ address: string; topics: string[]; data: string }>;
}

function fakeChain(options: { atomic: boolean; unclear?: boolean; batchError?: Error; edit?: (call: { to: string; data: string }) => { to: string; data: string } }) {
  let chain = 1n;
  let finalized = 0n;
  const allowances = new Map<string, bigint>();
  const mined: Mined[] = [];
  const seen: string[] = [];
  const savedAtPrompt: Array<string | null> = [];
  let watchedKey = "";
  const mine = (transaction: { to: string; data: string }) => {
    const block = BigInt(mined.length + 10);
    const decoded = decodeFunctionData({ abi: depositAbi, data: transaction.data as Hex });
    const logs = [];
    if (decoded.functionName === "approve") allowances.set(transaction.to.toLowerCase(), BigInt(decoded.args[1]));
    else {
      const [item, token, amount, keptTo] = decoded.args;
      logs.push({ address: transaction.to, topics: [depositedTopic, word(1n), item, pad(payerAddress as Hex)], data: encodeAbiParameters([{ type: "address" }, { type: "uint128" }, { type: "address" }], [token, amount, keptTo]) });
    }
    const entry: Mined = { hash: `0x${(mined.length + 1).toString(16).padStart(64, "c")}`, from: payerAddress, to: transaction.to, input: transaction.data, block, logs };
    mined.push(entry);
    return entry;
  };
  const provider = {
    request({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) {
      return Promise.resolve().then(() => {
        seen.push(method);
        const [first] = params as ReadonlyArray<Record<string, unknown>>;
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.address];
        if (method === "eth_chainId") return quantity(chain);
        if (method === "wallet_switchEthereumChain") {
          chain = BigInt(String(first?.chainId));
          return null;
        }
        if (method === "eth_getCode") return "0x6080";
        if (method === "eth_call") {
          const data = String(first?.data);
          if (data.startsWith("0x70a08231")) return word(10n ** 30n);
          if (data.startsWith("0xdd62ed3e")) return word(allowances.get(String(first?.to).toLowerCase()) ?? 0n);
          return word(0n);
        }
        if (method === "eth_estimateGas") return "0x5208";
        if (method === "wallet_getCapabilities") return options.atomic ? { [quantity(chain)]: { atomic: { status: "supported" } } } : {};
        if (method === "eth_sendTransaction") {
          savedAtPrompt.push(sessionStorage.getItem(watchedKey));
          if (options.unclear === true) throw Object.assign(new Error("The wallet lost the request."), { code: -32603 });
          const asked = first as unknown as { to: string; data: string };
          return mine(options.edit?.(asked) ?? asked).hash;
        }
        if (method === "wallet_sendCalls") {
          savedAtPrompt.push(sessionStorage.getItem(watchedKey));
          if (options.batchError !== undefined) throw options.batchError;
          const last = (first as unknown as { calls: Array<{ to: string; data: string }> }).calls.map(mine).at(-1);
          return { id: `batch-${last?.hash ?? ""}` };
        }
        if (method === "wallet_getCallsStatus") return { status: 200, receipts: [{ transactionHash: String(params[0]).slice(6) }] };
        if (method === "eth_getTransactionReceipt") {
          const entry = mined.find((item) => item.hash === params[0]);
          return entry === undefined ? null : { status: "0x1", transactionHash: entry.hash, blockNumber: quantity(entry.block), blockHash: blockHash(entry.block), logs: entry.logs.map((log, index) => ({ ...log, blockNumber: quantity(entry.block), blockHash: blockHash(entry.block), transactionHash: entry.hash, logIndex: quantity(BigInt(index)), removed: false })) };
        }
        if (method === "eth_getTransactionByHash") {
          const entry = mined.find((item) => item.hash === params[0]);
          return entry === undefined ? null : { from: entry.from, to: entry.to, input: entry.input, value: "0x0" };
        }
        if (method === "eth_getBlockByNumber") return params[0] === "finalized" ? { number: quantity(finalized), hash: blockHash(finalized) } : { number: params[0], hash: blockHash(BigInt(String(params[0]))), timestamp: "0x6a540000" };
        throw Object.assign(new Error(`unsupported ${method}`), { code: 4200 });
      });
    },
  };
  return {
    provider,
    seen,
    mined,
    savedAtPrompt,
    watch: (key: string) => {
      watchedKey = key;
    },
    finalize: () => {
      finalized = 1_000n;
    },
  };
}

function announce(uuid: string, provider: unknown) {
  window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid, name: "Payer wallet", rdns: "test.payer", icon: "data:image/svg+xml,<svg/>" }, provider }) }));
}

function started(fetch: typeof globalThis.fetch, switches: { submissionFee: boolean; reportDeposit: boolean } = { submissionFee: true, reportDeposit: true }, terms = publishedTerms) {
  const setup = Layer.succeed(FeeSetup, { ...switches, terms });
  const runtime = ManagedRuntime.make(Layer.mergeAll(walletChoiceServices, webCrypto, FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetch), setup));
  cleanups.push(() => void runtime.dispose());
  return runtime;
}

const walletId = Effect.gen(function* () {
  const choice = yield* WalletChoice;
  return (yield* choice.current()).find((offer) => offer.name === "Payer wallet")?.id ?? 0;
});

const shownPage = (pay: FeePay) => Effect.gen(function* () {
  const state = yield* pay.machine.get();
  const shown = yield* pay.shown();
  return { page: state.page, dueWays: state.dueWays, due: shown.record?.due.map((way) => way.symbol) ?? [], solana: shown.record?.solana?.programId ?? null, withheld: shown.record?.slopWithheld ?? false, paid: shown.record?.paid?.depositId ?? 0, refused: shown.message !== "" };
});

// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"; spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"; spec/frontend/feePages.md, "Nothing is offered while the deposit is switched off, and a recorded deposit is still shown"
describe("Pay a refundable deposit for a pull request or a", () => {
  it("a switched-off build offers nothing and still shows", async () => {
    const opened = async (address: PayAddress, held: Partial<Api>, switches?: { submissionFee: boolean; reportDeposit: boolean }, terms = publishedTerms) => {
      const runtime = started(api(held).fetch, switches, terms);
      return runtime.runPromise(Effect.flatMap(openPayPage(address, sessionSlots()), shownPage));
    };
    const solanaEntry = (overrides: Record<string, unknown> = {}) => ({
      network: publishedSolanaTerms.network,
      chainId: null,
      contract: publishedSolanaTerms.programId,
      token: publishedSolanaTerms.token,
      symbol: publishedSolanaTerms.symbol,
      decimals: publishedSolanaTerms.decimals,
      amount: stableMinor,
      minimumAccepted: stableMinor,
      keptTo: publishedSolanaTerms.keptTo,
      ...overrides,
    });
    const solanaOffTerms = { ...publishedTerms, solana: { ...publishedSolanaTerms, switchedOn: false } };
    const dueBoth = pullRecord([stableWay(), slopWay(slopAmount)]);
    const dueWithSolana = pullRecord([stableWay(), slopWay(slopAmount), solanaEntry()]);
    const result = {
      solanaSwitchedOn: publishedSolanaTerms.switchedOn,
      solanaPublishedProgram: publishedSolanaWay(publishedTerms, stableMinor)?.programId ?? null,
      solanaOffWay: publishedSolanaWay(solanaOffTerms, stableMinor),
      switchedOff: await opened(pullAddress, { item: dueBoth }, { submissionFee: false, reportDeposit: false }),
      reportSwitchedOff: await opened(reportAddress, { report: reportRecord([slopWay(reportAmount)]) }, { submissionFee: false, reportDeposit: false }),
      recordedWhileOff: await opened(pullAddress, { item: pullRecord([], { paid: paid("base-mainnet", usdc.address, stableMinor, false), outcome: "refund_due" }) }, { submissionFee: false, reportDeposit: false }),
      badAddress: await opened({ ...pullAddress, number: "07" }, {}),
      badCase: await opened({ kind: "report", caseId: "sc_x" }, {}),
      unlisted: await opened({ ...pullAddress, repo: "elsewhere" }, {}),
      noFee: await opened(pullAddress, {}),
      noDeposit: await opened(reportAddress, {}),
      due: await opened(pullAddress, { item: dueBoth }),
      dueWithSolana: await opened(pullAddress, { item: dueWithSolana }),
      dueSolanaOff: await opened(pullAddress, { item: dueWithSolana }, undefined, solanaOffTerms),
      otherSolanaProgram: await opened(pullAddress, { item: pullRecord([stableWay(), solanaEntry({ contract: "11111111111111111111111111111111" })]) }),
      otherContract: await opened(pullAddress, { item: pullRecord([stableWay({ contract: `0x${"1".repeat(40)}` })]) }),
      otherDestination: await opened(pullAddress, { item: pullRecord([stableWay({ keptTo: publishedTerms.burn })]) }),
      otherNetwork: await opened(pullAddress, { item: pullRecord([stableWay({ chainId: 1 })]) }),
      otherCase: await opened(reportAddress, { report: { ...reportRecord([slopWay(reportAmount)]), caseId: "sc_anothercase1" } }),
      reportInStable: await opened(reportAddress, { report: reportRecord([stableWay()]) }),
      offRate: await opened(pullAddress, { item: pullRecord([stableWay(), slopWay((BigInt(slopAmount) + 1n).toString())]) }),
      rateUnread: await opened(pullAddress, { item: dueBoth, rate: "down" }),
    };
    const nothing = { dueWays: 0, due: [] };
    expect(result).toMatchObject({
      solanaSwitchedOn: true,
      solanaPublishedProgram: "4St4KPBhaHZw29gEaqstU9TzYHRfXLq7aat932r1uzW7",
      solanaOffWay: null,
      switchedOff: { page: "SwitchedOff", ...nothing },
      reportSwitchedOff: { page: "SwitchedOff", dueWays: 0 },
      recordedWhileOff: { page: "Recorded", dueWays: 0, paid: 1 },
      badAddress: { page: "NotAddressed", ...nothing },
      badCase: { page: "NotAddressed", ...nothing },
      unlisted: { page: "NotRegistered", ...nothing },
      noFee: { page: "NothingAsked", ...nothing },
      noDeposit: { page: "NothingAsked", ...nothing },
      due: { page: "Due", dueWays: 2, due: ["USDC", "SLOP"], solana: null, withheld: false },
      dueWithSolana: { page: "Due", dueWays: 3, due: ["USDC", "SLOP"], solana: "4St4KPBhaHZw29gEaqstU9TzYHRfXLq7aat932r1uzW7", withheld: false },
      dueSolanaOff: { page: "Due", dueWays: 2, due: ["USDC", "SLOP"], solana: null, withheld: false },
      otherSolanaProgram: { page: "Failed", ...nothing, refused: true },
      otherContract: { page: "Failed", ...nothing, refused: true },
      otherDestination: { page: "Failed", ...nothing, refused: true },
      otherNetwork: { page: "Failed", ...nothing, refused: true },
      otherCase: { page: "Failed", ...nothing, refused: true },
      reportInStable: { page: "Failed", ...nothing, refused: true },
      offRate: { page: "Failed", ...nothing, refused: true },
      rateUnread: { page: "Due", dueWays: 1, due: ["USDC"], withheld: true },
    });
  });
});

// spec/fees/submissionFeeStandingDeposits.md, "Story: Take and settle standing deposits only as burned SLOP on the standing ledger"; spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"; spec/frontend/feePages.md, "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour"
describe("Pay a standing deposit from its API record", () => {
  it("an asked deposit offers one SLOP way, then is", async () => {
    const githubId = "4242";
    const item = standingDepositItem(githubId, 1);
    const standingAddress: PayAddress = { kind: "standingDeposit", githubId, item };
    const standingAmount = (40n * 10n ** 18n).toString();
    const row = (settled: Record<string, unknown> = {}) => ({ round: 1, item, amount: standingAmount, askedAt, paid: null, withdrawRequestedAt: null, outcome: null, outcomeReason: null, outcomeAt: null, resolveTransaction: null, ...settled });
    const answer = (deposit: unknown) => ({ schema: "slop-standing-deposit-v1", deployed: true, network: "robinhood-mainnet", chainId: robinhood.chainId, contract: STANDING_DEPOSIT_CONTRACT, token: slop.address, symbol: "SLOP", decimals: 18, keptTo: publishedTerms.burn, quote: (41n * 10n ** 18n).toString(), deposit, covers: [] });
    const chain = fakeChain({ atomic: false });
    const { held: served, fetch } = api({ standing: answer(row()) });
    const runtime = started(fetch, undefined, standingTerms);
    const page = (loaded: Exit.Exit<Effect.Success<ReturnType<typeof loadStandingDeposit>>, { readonly message: string }>) =>
      Exit.isSuccess(loaded) ? { due: loaded.value.deposit?.due.map((way) => [way.symbol, way.amount]) ?? [], paid: loaded.value.deposit?.paid?.depositId ?? 0 } : loaded.cause.toString().includes("could not be checked") ? "refused" : "failed";
    const asked = page(await runtime.runPromiseExit(loadStandingDeposit(githubId)));
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(standingAddress, sessionSlots());
      const opened = yield* shownPage(pay);
      if (opened.page !== "Due") return { opened };
      yield* pay.connect(yield* walletId);
      yield* pay.review();
      yield* pay.pay();
      yield* pay.check("");
      yield* pay.review();
      yield* pay.pay();
      yield* pay.check("");
      chain.finalize();
      served.standing = answer(row({ paid: { at: "2026-11-20T11:00:00.000Z", network: "robinhood-mainnet", depositId: 1, token: slop.address, amount: standingAmount, transaction: `0x${"a".repeat(64)}`, finalized: true } }));
      const final = yield* pay.check("");
      return { opened, final: [final.evidence, final.phase], recorded: (yield* shownPage(pay)).page };
    }));
    const paidPage = page(await runtime.runPromiseExit(loadStandingDeposit(githubId)));
    const [, deposit] = chain.mined;
    expect({ asked, ...result, depositTo: deposit?.to.toLowerCase(), paidPage }).toEqual({
      asked: { due: [["SLOP", standingAmount]], paid: 0 },
      opened: { page: "Due", dueWays: 1, due: ["SLOP"], solana: null, withheld: false, paid: 0, refused: false },
      final: ["Finished", "Idle"],
      recorded: "Recorded",
      depositTo: STANDING_DEPOSIT_CONTRACT.toLowerCase(),
      paidPage: { due: [], paid: 1 },
    });
  });
});

// spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"; spec/frontend/feePages.md, "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour"; spec/frontend/walletAttempt.md, "A wallet prompt starts only after storage creates an empty slot"; spec/frontend/batchedDeposit.md, "A separate approval proceeds at canonical inclusion and never counts as funding"
describe("Pay from a wallet and follow the deposit to final", () => {
  const separately = (address: PayAddress, held: Partial<Api>, item: string, recorded: (api: Api) => void) => async () => {
    const key = feeDepositKey(item);
    const chain = fakeChain({ atomic: false });
    chain.watch(key);
    const { held: served, fetch } = api(held);
    const runtime = started(fetch);
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(address, sessionSlots());
      yield* pay.connect(yield* walletId);
      yield* pay.review();
      const switched = chain.seen.includes("wallet_switchEthereumChain");
      yield* pay.pay();
      const approval = yield* pay.check("");
      yield* pay.review();
      yield* pay.pay();
      const included = yield* pay.check("");
      const kept = sessionStorage.getItem(key) !== null;
      chain.finalize();
      recorded(served);
      const final = yield* pay.check("");
      const page = yield* shownPage(pay);
      return { switched, approval: [approval.phase, approval.notice], included: [included.evidence, included.phase], kept, final: [final.evidence, final.notice, final.phase], page: page.page, slot: sessionStorage.getItem(key), marker: sessionStorage.getItem(depositedKey(item)) !== null };
    }));
    const [, deposit] = chain.mined;
    expect({
      ...result,
      calls: chain.mined.length,
      depositTo: deposit?.to.toLowerCase(),
      savedBeforePrompt: chain.savedAtPrompt.every((text) => text !== null),
      sends: chain.seen.filter((method) => method === "eth_sendTransaction").length,
    }).toMatchObject({
      switched: true,
      approval: ["Reviewed", "ApprovalConfirmed"],
      included: ["Received", "Sent"],
      kept: true,
      final: ["Finished", "VerifiedNotice", "Idle"],
      page: "Recorded",
      slot: null,
      marker: true,
      calls: 2,
      depositTo: (address.kind === "report" ? robinhood : base).contract.toLowerCase(),
      savedBeforePrompt: true,
      sends: 2,
    });
  };

  it("a wallet on another chain switches, approves the", separately(pullAddress, { item: pullRecord([stableWay()]) }, pullItem, (served) => {
    served.item = pullRecord([], { paid: paid("base-mainnet", usdc.address, stableMinor, true) });
  }));

  it("the same pay form pays a report's SLOP deposit on", separately(reportAddress, { report: reportRecord([slopWay(reportAmount)]) }, reportItem, (served) => {
    served.report = reportRecord([], { paid: paid("robinhood-mainnet", slop.address, reportAmount, true) });
  }));

  it("an unclear wallet answer is kept until the payer", async () => {
    const chain = fakeChain({ atomic: false, unclear: true });
    const key = feeDepositKey(pullItem);
    chain.watch(key);
    const { fetch } = api({ item: pullRecord([stableWay()]) });
    const runtime = started(fetch);
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(pullAddress, sessionSlots());
      yield* pay.connect(yield* walletId);
      yield* pay.review();
      const sent = yield* Effect.exit(pay.pay());
      const unclear = yield* pay.machine.get();
      const kept = sessionStorage.getItem(key) !== null;
      const cleared = yield* pay.clearUnsent();
      const notice = (yield* pay.shown()).notice;
      const slot = sessionStorage.getItem(key);
      const disconnected = yield* pay.disconnect();
      return { refused: Exit.isFailure(sent), unclear: unclear.phase, kept, cleared: [cleared.phase, cleared.notice], notice, slot, wallet: disconnected.wallet === undefined, connected: (yield* pay.machine.get()).connected };
    }));
    expect({ ...result, sends: chain.seen.filter((method) => method === "eth_sendTransaction").length, calls: chain.mined.length }).toEqual({
      refused: true,
      unclear: "Unclear",
      kept: true,
      cleared: ["Idle", "LocalCleared"],
      notice: "Local request cleared. Review again before sending.",
      slot: null,
      wallet: true,
      connected: false,
      sends: 1,
      calls: 0,
    });
  });

  it.each([
    { reply: "direct capability refusal", error: Object.assign(new Error("Wallet capability unavailable"), { code: 5700 }), fallback: true, retained: false, retry: true },
    { reply: "nested capability code", error: Object.assign(new Error("The reply was lost"), { code: -32603, cause: { code: 5700 } }), fallback: false, retained: true, retry: true },
    { reply: "user decline", error: Object.assign(new Error("Declined"), { code: 4001 }), fallback: false, retained: false, retry: false },
  ])("fee deposit batch fallback handles $reply and preserves the saved intent when uncertain", async ({ error, fallback, retained, retry }) => {
    const key = feeDepositKey(pullItem);
    const chain = fakeChain({ atomic: true, batchError: error });
    chain.watch(key);
    const { fetch } = api({ item: pullRecord([stableWay()]) });
    const runtime = started(fetch);
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(pullAddress, sessionSlots());
      yield* pay.connect(yield* walletId);
      yield* pay.review();
      const denied = yield* Effect.exit(pay.pay());
      const phase = (yield* pay.machine.get()).phase;
      const batched = (yield* pay.shown()).reviewed?.facts.batch;
      const saved = sessionStorage.getItem(key);
      const again = retry ? Exit.isSuccess(yield* Effect.exit(pay.pay())) : false;
      const recovered = retained ? (yield* (yield* openPayPage(pullAddress, sessionSlots())).machine.get()).phase : undefined;
      return { denied: Exit.isFailure(denied), phase, batched, saved, again, recovered, kept: sessionStorage.getItem(key) === saved };
    }));
    expect(chain.savedAtPrompt[0]).toEqual(expect.any(String));
    expect(result).toEqual({ denied: true, phase: retained ? "Unclear" : "Reviewed", batched: !fallback, saved: retained ? chain.savedAtPrompt[0] : null, again: fallback, recovered: retained ? "Unclear" : undefined, kept: !fallback });
    expect(chain.seen.filter((method) => method === "wallet_sendCalls" || method === "eth_sendTransaction")).toEqual(fallback ? ["wallet_sendCalls", "eth_sendTransaction"] : ["wallet_sendCalls"]);
    expect(chain.mined.map((call) => decodeFunctionData({ abi: depositAbi, data: call.input as Hex }).functionName)).toEqual(fallback ? ["approve"] : []);
  });

  const otherAddress = `0x${"5".repeat(40)}`;
  const approveData = (spender: string, amount: bigint) => encodeFunctionData({ abi: depositAbi, functionName: "approve", args: [spender as Hex, amount] });
  it.each([
    { edited: "a raised spending cap", token: slop.address, spender: robinhood.contract, amount: BigInt(slopAmount) * 5n, approval: ["Reviewed", "ApprovalConfirmed"], error: "", included: ["Received", "Sent"], calls: 2 },
    { edited: "a lowered spending cap", token: slop.address, spender: robinhood.contract, amount: BigInt(slopAmount) - 1n, approval: ["Sent", "Quiet"], error: "This transaction does not match the pending wallet action. Check its hash in your wallet.", included: null, calls: 1 },
    { edited: "another spender", token: slop.address, spender: otherAddress, amount: BigInt(slopAmount) * 5n, approval: ["Sent", "Quiet"], error: "This transaction does not match the pending wallet action. Check its hash in your wallet.", included: null, calls: 1 },
    { edited: "another token", token: otherAddress, spender: robinhood.contract, amount: BigInt(slopAmount) * 5n, approval: ["Sent", "Quiet"], error: "This transaction does not match the pending wallet action. Check its hash in your wallet.", included: null, calls: 1 },
  ])("an approval sent with $edited settles only if it covers the way", async ({ token, spender, amount, approval, error, included, calls }) => {
    const chain = fakeChain({ atomic: false, edit: (call) => (decodeFunctionData({ abi: depositAbi, data: call.data as Hex }).functionName === "approve" ? { to: token, data: approveData(spender, amount) } : call) });
    chain.watch(feeDepositKey(pullItem));
    const { fetch } = api({ item: pullRecord([stableWay(), slopWay(slopAmount)]) });
    const runtime = started(fetch);
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(pullAddress, sessionSlots());
      yield* pay.connect(yield* walletId);
      yield* pay.choose(`robinhood-mainnet:${slop.address.toLowerCase()}`);
      yield* pay.review();
      yield* pay.pay();
      const approved = yield* pay.check("");
      const refused = (yield* pay.shown()).error;
      if (approved.phase !== "Reviewed") return { approval: [approved.phase, approved.notice], error: refused, included: null };
      yield* pay.review();
      yield* pay.pay();
      const deposited = yield* pay.check("");
      return { approval: [approved.phase, approved.notice], error: refused, included: [deposited.evidence, deposited.phase] };
    }));
    const deposit = chain.mined[1];
    expect({ ...result, calls: chain.mined.length, deposited: deposit === undefined ? null : decodeFunctionData({ abi: depositAbi, data: deposit.input as Hex }).args[2] }).toEqual({
      approval,
      error,
      included,
      calls,
      deposited: calls === 2 ? BigInt(slopAmount) : null,
    });
  });

  it("a batching wallet pays SLOP in one request, and a", async () => {
    const chain = fakeChain({ atomic: true });
    const key = feeDepositKey(pullItem);
    chain.watch(key);
    const { fetch } = api({ item: pullRecord([stableWay(), slopWay(slopAmount)]) });
    const runtime = started(fetch);
    const result = await runtime.runPromise(Effect.gen(function* () {
      announce(crypto.randomUUID(), chain.provider);
      const pay = yield* openPayPage(pullAddress, sessionSlots());
      yield* pay.connect(yield* walletId);
      yield* pay.choose(`robinhood-mainnet:${slop.address.toLowerCase()}`);
      yield* pay.review();
      const reference = yield* pay.pay();
      chain.finalize();
      const final = yield* pay.check("");
      yield* pay.review();
      const again = yield* Effect.exit(pay.pay());
      return { batched: reference.startsWith("batch-"), final: [final.evidence, final.phase], again: Exit.isFailure(again), within: (yield* pay.machine.get()).dueWays > 0 };
    }));
    expect({ ...result, batches: chain.seen.filter((method) => method === "wallet_sendCalls").length, sends: chain.seen.filter((method) => method === "eth_sendTransaction").length, calls: chain.mined.length }).toMatchObject({
      batched: true,
      final: ["Finished", "Idle"],
      again: true,
      within: true,
      batches: 1,
      sends: 0,
      calls: 2,
    });
  });
});

describe("project update draft saving (run279)", () => {
  it('a failed draft save can be retried by writing the same edit again (spec/frontend/projectDrafts.md, "Each saved setup draft has a strictly greater revision than the record it replaces")', async () => {
    const calls: Array<string | null> = [];
    let failures = 1;
    const saver = {
      save: (payload: string | null) => Effect.sync(() => {
        calls.push(payload);
        const failed = failures > 0;
        failures -= 1;
        return { payload, saving: false, failed };
      }),
    };
    const store = editStore(null, saver as never);
    const settle = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };
    const write = () => store.update(() => ({ fields: { headline: "Same" }, baseRevision: 1 }));
    write();
    await settle();
    expect(store.get().saveFailed).toBe(true);
    write();
    await settle();
    expect(calls).toHaveLength(2);
    expect(store.get().saveFailed).toBe(false);
    write();
    await settle();
    expect(calls).toHaveLength(2);
    const rejectingCalls: Array<string | null> = [];
    let rejections = 1;
    const rejectingSaver = {
      save: (payload: string | null) => {
        rejectingCalls.push(payload);
        if (rejections > 0) {
          rejections -= 1;
          return Effect.fail(new Error("save rejected"));
        }
        return Effect.sync(() => ({ payload, saving: false, failed: false }));
      },
    };
    const rejectingStore = editStore(null, rejectingSaver as never);
    const rewrite = () => rejectingStore.update(() => ({ fields: { headline: "Same" }, baseRevision: 1 }));
    rewrite();
    await settle();
    expect(rejectingStore.get().saveFailed).toBe(true);
    expect(rejectingStore.get().saving).toBe(false);
    rewrite();
    await settle();
    expect(rejectingCalls).toHaveLength(2);
    expect(rejectingStore.get().saveFailed).toBe(false);
  });
});
