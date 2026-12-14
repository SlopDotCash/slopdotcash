import { feeNetworks } from "@repo/backend/client";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { accessible, at as onPath, named, shown, signIn, site } from "./support/ui/browser.ts";
import type { Target } from "./support/ui/protocol.ts";

const users = {
  ana: { id: 2101, login: "octo-ana" },
  ben: { id: 2102, login: "octo-ben" },
  root: { id: 9001, login: "octo-root" },
} as const;

type User = (typeof users)[keyof typeof users];

const base = feeNetworks.find((network) => network.chainId === 8453);
const contract = (base?.contract ?? "").toLowerCase();
const token = (base?.tokens.find((entry) => entry.symbol === "USDC")?.address ?? "").toLowerCase();
const feeWallet = `0x${"fe".repeat(20)}`;
const strangerWallet = `0x${"5a".repeat(20)}`;
const repositoryId = 7301;
const project = "check-kit";
const fee = 20_000_000;
const hour = 3600;
const sentTransactions = async () => (await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction").length;
const word = (seed: number) => `0x${seed.toString(16).padStart(64, "0")}`;
const hex = (seed: string) => seed.repeat(64).slice(0, 64);
const article = (kind: string) => named("article", `${kind} check`);
const within = (target: Target, inner: Target): Target => ({ ...inner, within: target });
const sentNotice: Target = { text: "This check updates once the transaction is final." };

interface Seeded {
  readonly id: number;
  readonly requester: User;
  readonly requesterWallet: string;
  readonly phase: string;
  readonly kind?: string;
  readonly checker?: User;
  readonly checkerWallet?: string;
  readonly ago?: number;
  readonly delivery?: { readonly verdict: string; readonly notes: string };
  readonly reason?: string;
  readonly escalated?: boolean;
}

const decisionNone = { decided: false, uphold: false, byBot: false, byRule: false, model: "", provider: "", evidenceDigest: "", confidenceHundredths: 0, moderator: 0 };

async function seed(check: Seeded) {
  const now = Math.floor(Date.now() / 1000);
  const at = now - (check.ago ?? 600);
  const checkId = word(check.id);
  const held = check.phase === "Requested" ? 0 : fee;
  const reportDigest = check.delivery === undefined ? "" : word(check.id + 1000);
  const delivered = check.phase === "Delivered" || check.phase === "Disputed";
  const reasonDigest = check.reason === undefined ? "" : word(check.id + 2000);
  const state = {
    now,
    phase: check.phase,
    requester: check.requester.id,
    requesterWallet: check.requesterWallet,
    checkId,
    terms: { network: "base-mainnet", chainId: 8453, confirmations: 30, contract, startBlock: 1, token, feeWallet, resolver: `0x${"5e".repeat(20)}`, codeHash: word(77) },
    checker: check.checker?.id ?? 0,
    checkerWallet: check.checkerWallet ?? "",
    arbiter: 0,
    feeMinor: fee,
    shareBps: 8500,
    escrowHeld: held,
    checkerPaid: 0,
    platformPaid: 0,
    requesterRefunded: 0,
    pkg: { repositoryId, baseRevision: "c956817", diffDigest: hex("a"), summaryDigest: hex("b"), sizeBytes: 4096, redacted: true },
    verdict: check.delivery?.verdict ?? "NoVerdict",
    reportDigest,
    browserDelivered: check.delivery !== undefined,
    chainReportDigest: delivered ? reportDigest : "",
    openedAt: check.phase === "Requested" ? 0 : at,
    claimedAt: check.checker === undefined ? 0 : at,
    assignedAt: check.phase === "Assigned" || delivered ? at : 0,
    deliveredAt: delivered ? at : 0,
    disputedAt: check.phase === "Disputed" ? at : 0,
    disputeReasonDigest: reasonDigest,
    resolution: "NoResolution",
    route: "NotReleased",
    checkerStrikeRecorded: false,
    request: { kind: check.kind ?? "ManualQa", stepsDigest: hex("c"), environment: check.kind === "DeviceTest" ? "Pixel 8, Android 15, Chrome 131" : "" },
    evidence: check.delivery === undefined ? { digest: "", sizeBytes: 0 } : { digest: hex("d"), sizeBytes: 52428800 },
    seen: [],
    notices: [...((check.phase === "Assigned" || delivered) && check.checker !== undefined ? ["CheckAssigned"] : []), ...(delivered ? ["DeliveryLanded"] : []), ...(check.phase === "Disputed" ? ["DisputeOpened"] : []), ...(check.escalated === true ? ["DisputeEscalated"] : [])],
    escalated: check.escalated === true,
    decision: decisionNone,
    resolverSigned: false,
    creditedMinor: 0,
    creditPayee: "",
    creditWithdrawn: false,
    feeOwedMinor: 0,
    feeSwept: false,
  };
  const iso = new Date(at * 1000).toISOString();
  await site.sql(
    "INSERT INTO human_checks(check_id,deposit_id,requester_github_id,requester_wallet,network,chain_id,contract,token,fee_wallet,kind,fee_minor,share_bps,repository_id,opened_at,phase,checker_github_id,state_json,version,updated_at) VALUES(?,?,?,?,'base-mainnet',8453,?,?,?,?,?,8500,?,?,?,?,?,1,?)",
    checkId,
    word(check.id + 500),
    String(check.requester.id),
    check.requesterWallet,
    contract,
    token,
    feeWallet,
    check.kind ?? "ManualQa",
    fee,
    repositoryId,
    iso,
    check.phase,
    check.checker === undefined ? null : String(check.checker.id),
    JSON.stringify(state),
    iso,
  );
  if (check.delivery !== undefined && check.checker !== undefined)
    await site.sql(
      "INSERT INTO human_check_deliveries(check_id,checker_github_id,verdict,notes,notes_digest,evidence_digest,evidence_bytes,report_digest,delivered_at) VALUES(?,?,?,?,?,?,52428800,?,?)",
      checkId,
      String(check.checker.id),
      check.delivery.verdict,
      check.delivery.notes,
      hex("e"),
      hex("d"),
      reportDigest,
      iso,
    );
  if (check.reason !== undefined)
    await site.sql("INSERT INTO human_check_dispute_reasons(check_id,requester_github_id,reason,reason_digest,at) VALUES(?,?,?,?,?)", checkId, String(check.requester.id), check.reason, reasonDigest, iso);
  return checkId;
}

async function registerProject() {
  const steward = users.root;
  const repository = `${steward.login}/${project}`;
  const manifest = JSON.stringify({
    schemaVersion: "1",
    id: project,
    slug: project,
    name: "Check kit",
    eyebrow: "Open-source project",
    headline: "Check tooling.",
    description: "Tooling a person checks by hand.",
    listingTier: "community",
    status: "active",
    steward: { displayName: steward.login, kind: "individual", github: { actorId: String(steward.id), nodeId: `U_${steward.login}`, login: steward.login, type: "User", profileUrl: `https://github.com/${steward.login}` }, website: null },
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: String(repositoryId), repositoryNodeId: `R_kgDO${repositoryId.toString(36)}`, proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/${repository}/blob/${"a".repeat(40)}/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [{ id: repository, displayName: repository, githubUrl: `https://github.com/${repository}`, description: "Check tooling.", integrationBranch: "main" }],
    skill: { id: `contribute-to-${project}`, publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: `/projects/${project}/skill.md` },
    reviewSkill: { id: `review-${project}-contributions`, sourcePath: "skills/project-reviewer-template" },
    rewardAsset: { network: "ethereum", chainId: "1", cluster: null, kind: "stablecoin", address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6, verifiedAt: "2026-11-01T00:00:00.000Z" },
    reward: { kind: "monthly-pool", currency: "USDC", chain: "ethereum", rewardStartAt: "2026-11-01T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "0", monthlyCapDisplay: "$0", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 100, unusedFunds: "rollover-without-cap-increase", fundingState: "pledged" },
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: `funding/${project}`, addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: `https://github.com/${repository}`, issues: `https://github.com/${repository}/issues` },
  });
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(manifest))), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const now = new Date().toISOString();
  await site.sql("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,actor_github_id,actor_github_login,created_at) VALUES(?,1,?,?,?,?,?,?)", project, manifest, digest, "Register check project", String(steward.id), steward.login, now);
  await site.sql("INSERT INTO project_revision_kinds(project_id,revision,kind) VALUES(?,1,'Created')", project);
  await site.sql("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'active',1,?,?,?,?)", project, manifest, digest, now, now);
  await site.sql("INSERT INTO project_repositories(repository_key,project_id) VALUES(?,?)", repository, project);
}

async function connectWallet() {
  await site.click(named("button", "Connect Anvil Wallet"));
  await shown(named("group", "Connected wallet")).toMatchObject({ visible: true });
}

beforeEach(async () => {
  await site.start();
  for (const user of Object.values(users)) await site.user(user.id, user.login);
});

afterEach(async () => {
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

// spec/slopbot/humanChecks.md, "Story: Hold the check fee in the requester's own deposit and release 80 to 85 percent on accepted or undisputed completion"; spec/slopbot/humanChecks.md, "Story: Open a request only where a paused-until-activated contract is published and the mode is live"
describe("Hold the check fee in the requester's own deposit", () => {
  // spec/slopbot/humanChecks.md, "The terms name each network's contract, token and fee wallet, and only `live` with a deployed contract opens a request"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"
  it("a signed-out visitor signs in in place, and with checks off no request form is offered", async () => {
    await site.open("/checks");
    await shown(named("heading", "Human checks", { level: 1 })).toMatchObject({ visible: true });
    await shown(named("link", "Sign in with GitHub")).toMatchObject({ visible: true });
    await signIn(users.ana.login, "/checks");
    await shown({ text: "Paid checks are not taking requests." }).toMatchObject({ visible: true });
    await shown(named("form", "Request a check")).toMatchObject({ count: 0 });
    await shown(named("region", "Your requests")).toMatchObject({ text: expect.stringContaining("No requests yet.") as unknown });
    await accessible();
  });

  // spec/slopbot/humanChecks.md, "A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized"; spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"
  it("a saved request shows its terms, and its deposit is sent only from the wallet it names", async () => {
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    const wallet = ((await site.walletAddresses()).evm ?? "").toLowerCase();
    const checkId = await seed({ id: 11, requester: users.ana, requesterWallet: wallet, phase: "Requested" });
    await signIn(users.ana.login, "/checks");
    const deposit = article("Manual QA");
    await shown(deposit).toMatchObject({ text: expect.stringContaining("Waiting for your deposit") as unknown });
    expect((await site.read(deposit)).text).toContain("17 USDC");
    expect((await site.read(deposit)).text).toContain("You can revoke it for a full refund until the checker's delivery lands on chain.");
    await shown(within(deposit, named("button", "Deposit 20 USDC"))).toMatchObject({ disabled: true });
    await connectWallet();
    const before = await sentTransactions();
    await site.click(within(deposit, named("button", "Deposit 20 USDC")));
    await shown(sentNotice).toMatchObject({ text: expect.stringMatching(/^Sent 0x[0-9a-f]{64}\. This check updates once the transaction is final\.$/u) as unknown });
    expect(await sentTransactions()).toBe(before + 1);
    expect(await site.sql("SELECT phase FROM human_checks WHERE check_id = ?", checkId)).toEqual([{ phase: "Requested" }]);
  });

  // spec/slopbot/humanChecks.md, "Delivery is the browser report plus the checker's on-chain delivery of its digest, and the requester sees the report only after a matching delivery lands"; spec/slopbot/humanChecks.md, "A dispute holds the fee within the 72-hour window, and Slopbot decides it only when the case is obvious and its reading is confident and recorded"
  it("the requester reads a landed report, then records a dispute reason and sends the dispute", async () => {
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    const wallet = ((await site.walletAddresses()).evm ?? "").toLowerCase();
    const checkId = await seed({ id: 21, requester: users.ana, requesterWallet: wallet, phase: "Delivered", checker: users.ben, checkerWallet: strangerWallet, ago: hour, delivery: { verdict: "ReadyToSubmit", notes: "Ran all three requests; each returned 200." } });
    await signIn(users.ana.login, "/checks");
    const delivered = article("Manual QA");
    await shown(delivered).toMatchObject({ text: expect.stringContaining("Report: Ready to submit") as unknown });
    expect((await site.read(delivered)).text).toContain("Dispute window ends");
    expect((await site.read(delivered)).text).toContain("Ran all three requests; each returned 200.");
    await shown(within(delivered, named("button", "Release the payment"))).toMatchObject({ visible: true });
    await connectWallet();
    await site.click(within(delivered, named("button", "Dispute")));
    await shown(within(delivered, { text: "Say what was wrong with the check." })).toMatchObject({ visible: true });
    const before = await sentTransactions();
    await site.fill(within(delivered, named("textbox", "Dispute reason")), "The recording shows only the first request.");
    await site.click(within(delivered, named("button", "Dispute")));
    await shown(sentNotice).toMatchObject({ visible: true });
    expect(await sentTransactions()).toBe(before + 1);
    expect(await site.sql("SELECT reason FROM human_check_dispute_reasons WHERE check_id = ?", checkId)).toEqual([{ reason: "The recording shows only the first request." }]);
  });
});

// spec/slopbot/humanChecks.md, "Story: Only an independent, eligible human checker claims a check"; spec/backend/checkerOptIn.md, "Story: Opt in to take paid checks"
describe("Only an independent, eligible human checker claims a check", () => {
  // spec/backend/checkerOptIn.md, "The opt-in starts off and only its member changes it from a signed-in browser session"; spec/slopbot/humanChecks.md, "Only a member who takes the request's kind is offered it open, and the requester sees no checker before a claim"; spec/slopbot/humanChecks.md, "Only the checker's own signed-in browser session claims or delivers a check"
  it("a member opts in to a kind, is offered an open check of it, claims it and delivers an assigned one", async () => {
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await registerProject();
    await signIn(users.ben.login, "/account#paid-checks");
    const settings = named("region", "Paid checks");
    await shown(within(settings, { text: "Status: off" })).toMatchObject({ visible: true });
    await site.click(within(settings, named("checkbox", "Manual QA")));
    await site.click(within(settings, named("button", "Take paid checks")));
    await shown(within(settings, named("status"))).toMatchObject({ text: "Saved. You take the kinds you chose." });
    await expect.poll(() => site.sql("SELECT opted_in FROM checker_opt_in WHERE github_id = ?", String(users.ben.id))).toEqual([{ opted_in: 1 }]);

    await site.click(named("button", "Connect EVM wallet"));
    await site.click(named("button", "Connect Anvil Wallet", { within: named("dialog", "Connect an EVM wallet") }));
    await shown(named("img", "Confirmed", { within: named("article", "EVM wallet") })).toMatchObject({ visible: true });
    const wallet = ((await site.walletAddresses()).evm ?? "").toLowerCase();

    const offeredId = await seed({ id: 31, requester: users.ana, requesterWallet: strangerWallet, phase: "Open" });
    const assignedId = await seed({ id: 41, requester: users.ana, requesterWallet: strangerWallet, phase: "Assigned", kind: "DeviceTest", checker: users.ben, checkerWallet: wallet });
    await site.open("/checks");
    const offered = within(named("region", "Open checks you can take"), article("Manual QA"));
    await shown(offered).toMatchObject({ text: expect.stringContaining("Offer ends") as unknown });
    await site.click(within(offered, named("button", "Claim")));
    const claimed = named("region", "Checks you claimed");
    await shown(within(claimed, article("Manual QA"))).toMatchObject({ text: expect.stringContaining("Waiting for the requester to assign your wallet on chain.") as unknown });
    expect(await site.sql("SELECT phase, checker_github_id FROM human_checks WHERE check_id = ?", offeredId)).toEqual([{ phase: "Claimed", checker_github_id: String(users.ben.id) }]);

    const assigned = within(claimed, article("Device test"));
    await shown(assigned).toMatchObject({ text: expect.stringContaining("Delivery due by") as unknown });
    await connectWallet();
    await site.select(within(assigned, named("combobox", "Verdict")), "Needs changes");
    await site.fill(within(assigned, named("textbox", "Notes")), "The deep link opens the browser instead of the app on Android.");
    await site.click(within(assigned, named("button", "Deliver")));
    await shown(within(assigned, { text: "Give the evidence SHA-256 in hexadecimal and its size in bytes." })).toMatchObject({ visible: true });
    await site.fill(within(assigned, named("textbox", "Recording or step log SHA-256")), "A".repeat(64));
    await site.fill(within(assigned, named("textbox", "Recording or step log size in bytes")), "52428800");
    const before = await sentTransactions();
    await site.click(within(assigned, named("button", "Deliver")));
    await shown(sentNotice).toMatchObject({ visible: true });
    expect(await sentTransactions()).toBe(before + 1);
    expect(await site.sql("SELECT verdict, evidence_bytes, evidence_digest FROM human_check_deliveries WHERE check_id = ?", assignedId)).toEqual([{ verdict: "NeedsChanges", evidence_bytes: 52428800, evidence_digest: "a".repeat(64) }]);
  });
});

// spec/slopbot/humanChecks.md, "Story: Slopbot decides an obvious dispute and a moderator decides the rest, and the resolver signs only the recorded decision"
describe("A moderator decides an escalated dispute", () => {
  // spec/slopbot/humanChecks.md, "A moderator who is neither requester nor checker decides an escalated dispute once"; spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"
  it("the emailed link opens the check, and the moderator's refund is recorded once", async () => {
    const checkId = await seed({ id: 51, requester: users.ana, requesterWallet: strangerWallet, phase: "Disputed", checker: users.ben, checkerWallet: `0x${"cb".repeat(20)}`, ago: hour, delivery: { verdict: "ReadyToSubmit", notes: "All good." }, reason: "Only one of three requests was run.", escalated: true });
    const noticeAt = new Date().toISOString();
    await site.sql("INSERT INTO notifications(event_key,recipient_github_id,kind,subject,action_path,source_at,created_at) VALUES(?,?,'human_check_dispute_review','Paid human check',?,?,?)", `human-check-dispute:${checkId}:escalated`, String(users.root.id), `/checks?check=${checkId}`, noticeAt, noticeAt);
    await signIn(users.root.login, "/inbox");
    const disputeNotice = named("link", "Dispute to decide", { exact: false });
    await site.click(named("radio", "Money"));
    await shown(disputeNotice).toMatchObject({ count: 0 });
    await site.click(named("radio", "Reviews"));
    await shown(disputeNotice).toMatchObject({ count: 1, href: `/checks?check=${checkId}` });
    await site.click(disputeNotice);
    await onPath(`/checks?check=${checkId}`);
    const disputed = article("Manual QA");
    await shown(disputed).toMatchObject({ text: expect.stringContaining("Dispute reason: Only one of three requests was run.") as unknown });
    expect((await site.read(disputed)).text).toContain("A moderator decides this dispute.");
    expect((await site.read(disputed)).text).toContain("Report: Ready to submit");
    await site.click(within(disputed, named("button", "Refund the requester")));
    await shown(disputed).toMatchObject({ text: expect.stringContaining("Decided by a moderator: refund the requester.") as unknown });
    await shown(within(disputed, named("button", "Refund the requester"))).toMatchObject({ count: 0 });
    expect(await site.sql("SELECT uphold, by_bot, moderator_github_id FROM human_check_decisions WHERE check_id = ?", checkId)).toEqual([{ uphold: 1, by_bot: 0, moderator_github_id: String(users.root.id) }]);
  });
});

// spec/slopbot/humanChecks.md, "Story: Hold the check fee in the requester's own deposit and release 80 to 85 percent on accepted or undisputed completion"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"
describe("Human checks on a phone", () => {
  // spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"
  it("at 375 px a claimed request shows its amounts, deadline and the assign and revoke actions without overflow", async () => {
    await seed({ id: 61, requester: users.ana, requesterWallet: strangerWallet, phase: "Claimed", checker: users.ben, checkerWallet: `0x${"cb".repeat(20)}` });
    await signIn(users.ana.login, "/checks");
    await site.view(375, 812, false);
    await site.open("/checks");
    const claimed = article("Manual QA");
    await shown(claimed).toMatchObject({ text: expect.stringContaining("Assignment due by") as unknown });
    expect((await site.read(claimed)).text).toContain("Checker receives (85%)");
    await shown(within(claimed, named("button", "Assign the checker"))).toMatchObject({ visible: true });
    await shown(within(claimed, named("button", "Revoke and refund 20 USDC"))).toMatchObject({ visible: true });
    await accessible();
  });
});
