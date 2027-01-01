// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"
import { heldMonthStartsAtHours } from "../gen/frontend__projections.ts";
import { creationOf } from "@repo/settlement/chain/evm/creation";
import { createVaultCalldata } from "@repo/settlement/chain/evm/factories";
import { registryProjectDigest } from "@repo/settlement/owner/ownerInstructions";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { accessible, at, named, shown, signIn, signOut, site } from "./support/ui/browser.ts";
import type { Target } from "./support/ui/protocol.ts";

const owner = { id: 2101, login: "octo-owner" } as const;
const helper = { id: 2102, login: "octo-helper" } as const;
const roles = { ADMIN_GITHUB_IDS: "9001", PROJECT_MODERATOR_GITHUB_IDS: "9001", OPERATOR_GITHUB_IDS: "9001" };
const refusedLoads = "^console Failed to load resource: the server responded with a status of 40[0139]";
const missingSnapshots = ["^404 GET /data/", "^console Failed to load resource: the server responded with a status of 404"] as const;
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const factory = "0x00000000000000000000000000000000000000fa";
const vaultPath = (id: string) => `/api/v1/project-vaults/${encodeURIComponent(id)}`;

const field = (label: string): Target => ({ label });
const text = (value: string, exact = false): Target => ({ text: value, exact });
const steps = named("region", "Steps");
const anyDepositForm: Target = { text: "Money sent straight to the vault's address does not count." };

type Manifest = Readonly<Record<string, unknown>>;

const cycleOf = (monthsAhead: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthsAhead, 1));
};
const cycleText = (monthsAhead: number) => cycleOf(monthsAhead).toISOString().slice(0, 7);
const holdingCounts = () => Date.now() >= heldMonthStartsAtHours * 3_600_000;

const moneyIn = () => named("heading", holdingCounts() ? `${monthName(0)} is funded.` : `The money is in. ${monthName(0)} counts from January 12.`);

const monthName = (monthsAhead: number) => new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(cycleOf(monthsAhead));
const parsed = (value: unknown): unknown => (typeof value === "string" ? JSON.parse(value) : value);

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const latest = async (id: string) => {
  const [row] = await site.sql("SELECT revision, status, manifest FROM projects WHERE id = ?", id);
  return { revision: Number(row?.revision), status: String(row?.status), manifest: parsed(row?.manifest) as Manifest };
};

let repositoryIds = 90_000;

async function createProject(name: string, amount?: string): Promise<string> {
  repositoryIds += 1;
  const repository = `${owner.login}/${name.toLowerCase().replaceAll(" ", "-")}`;
  await site.repository({ id: repositoryIds, owner: owner.login, name: repository.split("/")[1] ?? "", fork: false, archived: false, license: "MIT", files: { "README.md": `# ${name}\n`, "CONTRIBUTING.md": "Open a pull request against main.\n" } });
  await site.permission(repository, owner.login, "admin");
  await site.installation({ id: repositoryIds, account: owner.login, repositories: [repository] });
  await signIn(owner.login, "/projects/new");
  if ((await site.read(named("textbox", "GitHub repository"))).count === 0) await site.select(field("GitHub repository"), "Enter repository…");
  await site.fill(named("textbox", "GitHub repository"), repository);
  await shown(field("Integration branch")).toMatchObject({ disabled: false });
  await site.select(field("Integration branch"), "main");
  await site.fill(field("Project name"), name);
  await site.fill(field("Short description"), `${name} keeps its engine fast and correct.`);
  await site.fill(field("Goal"), `Make ${name} the dependable engine contributors reach for first.`);
  await site.fill(field("Acceptance criteria"), "Every change ships with a passing test and a short note.");
  await site.click(named("button", "Next"));
  await shown(field("No paid pool")).toMatchObject({ checked: true });
  if (amount !== undefined) {
    await site.click(field("Monthly rewards"));
    expect([(await site.read(named("radio", "Base"))).count, (await site.read(named("radio", "Ethereum"))).count]).toEqual([1, 0]);
    await site.fill(field("Amount / month (USDC)"), amount);
  }
  await site.click(named("button", "Next"));
  await shown(named("article", "Listing preview")).toMatchObject({ visible: true });
  await site.click(named("button", "Create project"));
  await shown(named("heading", "Project created", { level: 1 })).toMatchObject({ focused: true });
  const href = (await site.read(named("link", "Manage project"))).href ?? "";
  return decodeURIComponent(new URL(href, await site.where()).pathname.split("/")[2] ?? "");
}

async function rewrite(id: string, change: (manifest: Manifest) => Manifest, kind: "OwnerUpdate" | "Activated" = "OwnerUpdate") {
  const before = await latest(id);
  const changed = change(before.manifest);
  const written = JSON.stringify(changed);
  const digest = await sha256(written);
  const now = new Date().toISOString();
  await site.sql("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,actor_github_id,actor_github_login,created_at) VALUES(?,?,?,?,?,?,?,?)", id, before.revision + 1, written, digest, "Journey", String(owner.id), owner.login, now);
  await site.sql("INSERT INTO project_revision_kinds(project_id,revision,kind) VALUES(?,?,?)", id, before.revision + 1, kind);
  await site.sql("UPDATE projects SET status = ?, revision = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?", String(changed.status), before.revision + 1, written, digest, now, id);
}

async function pooled(id: string, reward: Manifest = {}) {
  await rewrite(id, (manifest) => {
    const escrow = manifest.escrow as { readonly deployments?: ReadonlyArray<{ readonly asset?: string }> } | undefined;
    return {
      ...manifest,
      rewardAsset: { network: "base", chainId: "8453", cluster: null, kind: "stablecoin", address: escrow?.deployments?.[0]?.asset ?? usdc, symbol: "USDC", decimals: 6, verifiedAt: "2026-11-01T00:00:00.000Z" },
      reward: { ...(manifest.reward as Manifest), kind: "monthly-pool", currency: "USDC", chain: "base", rewardStartAt: `${cycleText(0)}-01T00:00:00.000Z`, monthlyCapMinor: "5000000", monthlyCapDisplay: "$5", feeBasisPoints: 200, ...reward },
    };
  });
}

const bountyOnly = (repository: string): Manifest => ({
  version: "1",
  status: "open",
  rewardMode: "bounty-only",
  eligibility: "in-scope-security",
  fundingPolicy: "after-approval",
  amount: { currency: "USDC", decimals: 6, grossMinor: "10000000", network: "base" },
  split: { researcherBasisPoints: 7500, slopBasisPoints: 2500 },
  sponsor: { name: "Slop", githubId: null },
  funding: { state: "pledged" },
  capacity: { awards: null, closesAt: null, exhaustionRule: "Each qualifying finding is decided on its own." },
  scope: { sourceRevisions: [{ repository, commit: "0".repeat(40) }], deployments: [], includedAssets: [repository], excludedDependencies: [], testingPermission: "Use local tests only.", severityRubric: "Critical findings lose funds.", lossDefinition: "Any loss of user funds." },
  intake: { kind: "github-private-vulnerability-reporting", repository },
  responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
  approvers: { technical: [], financial: [], dispute: [] },
  dispute: { authority: "advisory", process: "Request a review through the private case appeal." },
  disclosure: "Keep reports private until the owner approves disclosure.",
  safeHarbor: "Report in good faith and follow the published testing rules.",
});

const startingNextMonth: Manifest = { cycleCaps: [{ cycleId: cycleText(0), monthlyCapMinor: "0" }] };

const fundPath = (id: string) => `/projects/${encodeURIComponent(id)}/fund`;

async function openFund(id: string) {
  expect((await site.open(fundPath(id))).status).toBe(200);
  await shown(named("heading", "Fund ", { level: 1, exact: false })).toMatchObject({ visible: true });
}

async function fits() {
  for (const width of [1280, 375]) {
    await site.view(width, 900, true);
    await accessible();
  }
  await site.view(1280, 900, true);
}

const sendDeposit = async () => {
  await site.click(named("button", "Connect Anvil Wallet"));
  await site.click(named("button", "Review deposit"));
  await site.click(named("button", "Approve", { exact: false, within: named("region", "Review vault action") }));
  await site.click(named("button", "Confirm deposit in wallet"));
  await shown(text("Sent, no need to send it again")).toMatchObject({ visible: true });
};

const latestPath = (id: string) => `/api/v1/payments/projects/${id}/vault/latest`;
const latestUnread = (id: string) => site.serve(latestPath(id), 200, { projectId: id, vaults: [], servedAt: new Date().toISOString() });
const arrived = text("has arrived and is waiting to be final. Nothing needs to be sent now. Come back in a little while.");
const latestShows = (id: string) =>
  expect.poll(async () => {
    const [vault] = ((await site.fetch("GET", latestPath(id))).body as { readonly vaults: ReadonlyArray<{ readonly finalized: { readonly free: string }; readonly latest: { readonly free: string } }> }).vaults;
    return vault !== undefined && vault.latest.free !== vault.finalized.free;
  }, { timeout: 30_000, interval: 1_000 }).toBe(true);
const walletSends = async () => (await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction").length;

const holdReads = async (id: string) => {
  const paths = ["/api/v1/pool-funding", `/api/v1/payments/projects/${id}/vault`];
  const bodies = await Promise.all(paths.map(async (path) => JSON.stringify((await site.fetch("GET", path)).body)));
  return async (free: string) => {
    for (const [index, path] of paths.entries()) await site.serve(path, 200, JSON.parse((bodies[index] ?? "").replaceAll('"freeBalance":"0"', `"freeBalance":"${free}"`)));
  };
};

beforeEach(async () => {
  await site.start();
  await site.deploy(roles);
  await site.allow(...missingSnapshots);
  for (const user of [owner, helper]) await site.user(user.id, user.login);
  await site.backendRpc();
});

afterEach(async () => {
  expect(await site.popups()).toBe(0);
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

describe("Fund a pool one step at a time", () => {
  // spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "Saving the amount changes the reward alone"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"; spec/frontend/fundPool.md, "A vault creation stops before the wallet opens when the wallet cannot pay the network fee"
  it("an owner goes from points only to a deposit on one page", async () => {
    const id = await createProject("Stepped");
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await site.walletAccount(6);
    const wallet = String((await site.walletAddresses()).evm).toLowerCase();
    const before = await latest(id);
    await openFund(id);
    await shown(text("Step 1", true)).toMatchObject({ visible: true });
    await shown(text("The pool's money sits in a vault that only your wallet controls. You can take unused money back for a 2% fee.", true)).toMatchObject({ visible: true });
    await shown(field("Network")).toMatchObject({ visible: true, disabled: false });
    await shown(field("Amount a month (USDC)")).toMatchObject({ value: "" });
    await fits();

    await site.fill(field("Amount a month (USDC)"), "5");
    await site.click(named("button", "Save amount"));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });
    const saved = await latest(id);
    expect(saved.revision).toBe(before.revision + 1);
    const rewardFields = new Set(["reward", "rewardAsset", "escrow"]);
    const rest = (manifest: Manifest) => Object.fromEntries(Object.entries(manifest).filter(([key]) => !rewardFields.has(key)));
    expect(rest(saved.manifest)).toEqual(rest(before.manifest));
    expect(saved.manifest.reward).toMatchObject({ kind: "monthly-pool", monthlyCapMinor: "5000000", currency: "USDC", chain: "base" });

    await shown(named("button", "Connect Anvil Wallet")).toMatchObject({ visible: true, disabled: false });
    await shown(named("switch", "Automatic monthly payment")).toMatchObject({ count: 0 });
    await shown(named("button", "Create vault")).toMatchObject({ count: 0 });
    await fits();
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(text("Your GitHub identity and this address become public and permanent.")).toMatchObject({ visible: true });
    await site.click(named("button", "Confirm this wallet"));
    await shown(text("Step 3", true)).toMatchObject({ visible: true });
    await shown(named("switch", "Automatic monthly payment")).toMatchObject({ checked: true });

    const { reward } = (await latest(id)).manifest as { readonly reward: { readonly monthlyCapMinor: string; readonly monthlyCapDisplay: string } };
    const creation = creationOf({ owner: wallet, projectDigest: registryProjectDigest(id), asset: usdc, bounty: false, monthlyCap: 5_000_000n, automatic: true });
    if (creation === undefined) throw new Error("no creation");
    const review = { payoutPolicy: "ordinary", family: "evm", network: "base-mainnet", owner: wallet, asset: usdc, cap: reward.monthlyCapMinor, capDisplay: reward.monthlyCapDisplay, automatic: true, chainId: "8453", existingVault: null, transaction: { from: wallet, to: factory, data: createVaultCalldata(creation), value: "0x0" } };
    await site.serve(vaultPath(id), 200, { revision: saved.revision, networks: ["base-mainnet"], review });
    await site.click(named("button", "Create vault"));
    await site.click(named("button", "Create vault in wallet"));
    await expect.poll(async () => (await site.walletAsked()).some((asked) => asked.method === "eth_sendTransaction"), { timeout: 30_000 }).toBe(true);
    await shown(text("Pending · don't resend")).toMatchObject({ visible: true });

    const deployed = await site.vault({ projectId: id });
    await rewrite(id, (manifest) => ({ ...manifest, rewardAsset: { ...(manifest.rewardAsset as Manifest), address: deployed.asset } }));
    const recorded = await latest(id);
    await site.serve(vaultPath(id), 200, { status: "registered", deployment: {}, project: {}, revision: recorded.revision, notice: "Vault registered." });
    await site.click(named("button", "Check transaction"));
    await shown(text("Step 4 of 4", true)).toMatchObject({ visible: true });
    await shown(named("heading", `Deposit for ${monthName(1)}`)).toMatchObject({ visible: true });
    await shown(text("Fund this project")).toMatchObject({ count: 0 });
    await shown(field("Token amount")).toMatchObject({ value: "5" });
    await shown(anyDepositForm).toMatchObject({ count: 1 });
    await at(fundPath(id));
  });

  // spec/frontend/fundPool.md, "The page shows the first unfinished step"
  it("coming back lands on the unfinished step", async () => {
    const id = await createProject("Returned");
    await site.vault({ projectId: id });
    await pooled(id);
    await openFund(id);
    await shown(text("Step 4 of 4", true)).toMatchObject({ visible: true });
    await shown({ ...named("img", "Done"), within: steps }).toMatchObject({ count: 3 });
    await shown(anyDepositForm).toMatchObject({ visible: true });
    await shown(named("button", "Save amount")).toMatchObject({ count: 0 });
    await fits();
  });

  // spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a pending deposit is not offered again", async () => {
    const id = await createProject("Pending");
    await site.vault({ projectId: id });
    await pooled(id);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "5", disabled: false });
    await site.click(named("button", "Review deposit"));
    const review = named("region", "Review vault action");
    await site.click(named("button", "Approve", { exact: false, within: review }));
    await shown(named("button", "Confirm deposit in wallet")).toMatchObject({ visible: true, disabled: false });
    await site.click(named("button", "Confirm deposit in wallet"));
    await expect.poll(async () => (await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction").length, { timeout: 30_000 }).toBe(2);
    await shown(text("Sent, no need to send it again")).toMatchObject({ visible: true });

    await openFund(id);
    await shown(text("Sent, no need to send it again")).toMatchObject({ visible: true });
    for (const label of ["Review deposit", "Confirm deposit in wallet"]) await shown(named("button", label)).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "The owner sees every step, a sponsor only a deposit into an active project's vault"
  it("someone with only write access is told who to ask", async () => {
    await site.allow(refusedLoads, `^403 GET /api/v1/project-vaults/`);
    const id = await createProject("Guarded");
    await site.permission(`${owner.login}/guarded`, helper.login, "write");
    await signOut(owner.login);
    await signIn(helper.login, fundPath(id));
    await shown(text("on GitHub, or the account this project is listed under, can set up its vault.")).toMatchObject({ visible: true });
    await shown(steps).toMatchObject({ count: 0 });
    await shown(named("textbox")).toMatchObject({ count: 0 });
    await fits();
  });

  // spec/frontend/fundPool.md, "The page shows the first unfinished step"
  it("a paused project explains the wait and still lets the owner continue", async () => {
    const id = await createProject("Waiting");
    expect((await latest(id)).status).toBe("paused");
    await openFund(id);
    await shown(text("This project is paused, so it is not listed yet.")).toMatchObject({ visible: true });
    await site.fill(field("Amount a month (USDC)"), "5");
    await site.click(named("button", "Save amount"));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });
    await shown(text("This project is paused, so it is not listed yet.")).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"
  it("a project without a monthly pool of its own is turned away", async () => {
    const id = await createProject("Elsewhere");
    const { manifest } = await latest(id);
    const { repository } = manifest.links as { readonly repository: string };
    const kinds: ReadonlyArray<Manifest> = [
      { ...manifest, securityBounty: bountyOnly(new URL(repository).pathname.slice(1)) },
      { ...manifest, reward: { ...(manifest.reward as Manifest), kind: "external-prize-share", externalOpportunity: { name: "Cup", advertisedAmountDisplay: "$100,000", deadlineAt: cycleOf(3).toISOString() } } },
    ];
    for (const kind of kinds) {
      await rewrite(id, () => kind);
      await openFund(id);
      await shown(text("This project does not use a monthly pool.", true)).toMatchObject({ visible: true });
      await shown(steps).toMatchObject({ count: 0 });
      await shown(named("button", "Save amount")).toMatchObject({ count: 0 });
    }
  });

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("the finished page says Ready, not funded", async () => {
    const id = await createProject("Finished");
    await site.vault({ projectId: id });
    await pooled(id, startingNextMonth);
    await site.sql("UPDATE vault_snapshots SET total_deposited = '5000000', free_balance = '5000000' WHERE project_id = ?", id);
    await openFund(id);
    await shown(named("heading", `Ready for ${monthName(1)}`)).toMatchObject({ visible: true });
    await shown(text(`When ${monthName(1)} starts, the pool shows as funded and work merged that month shares it.`, true)).toMatchObject({ visible: true });
    await shown(text(`Withdrawing before ${monthName(1)} begins would undo this.`, true)).toMatchObject({ visible: true });
    await shown(text(`${monthName(0)} is funded`)).toMatchObject({ count: 0 });
    await fits();
  });

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("a month is called funded once pool funding says so", async () => {
    const id = await createProject("Running");
    const deployed = await site.vault({ projectId: id });
    await pooled(id);
    await site.sql("INSERT INTO vault_month_starts(project_id,network,vault,period,free_balance,total_gross_withdrawn,block_number,block_time,observed_at) VALUES(?,'base-mainnet',?,?,'10000000','0','1',?,?)", id, deployed.vault, cycleText(0), `${cycleText(0)}-01T00:10:00.000Z`, new Date().toISOString());
    await site.sql("UPDATE vault_snapshots SET total_deposited = '10000000', free_balance = '10000000' WHERE project_id = ?", id);
    await openFund(id);
    await shown(named("heading", `${monthName(0)} is funded.`)).toMatchObject({ visible: true });
    await shown(named("heading", `Ready for ${monthName(1)}`)).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("a finished deposit is not asked for again after a reload or in another tab", async () => {
    const id = await createProject("Finished");
    await site.vault({ projectId: id });
    await pooled(id);
    const old = await site.fetch("GET", "/api/v1/pool-funding");
    await site.serve("/api/v1/pool-funding", 200, old.body);
    const totals = await site.fetch("GET", `/api/v1/payments/projects/${id}/vault`);
    await site.serve(`/api/v1/payments/projects/${id}/vault`, 200, totals.body);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Review deposit"));
    await site.click(named("button", "Approve", { exact: false, within: named("region", "Review vault action") }));
    await site.click(named("button", "Confirm deposit in wallet"));
    await shown(text("Sent, no need to send it again")).toMatchObject({ visible: true });
    await site.finalize();
    await site.click(named("button", "Check transaction"));
    const settled = async () => {
      await shown(text("Your deposit is in. The amounts here update once the vault's balance is read again.")).toMatchObject({ visible: true });
      await shown(named("button", "Check again")).toMatchObject({ visible: true, disabled: false });
      await shown(anyDepositForm).toMatchObject({ count: 0 });
      await shown(steps).toMatchObject({ count: 0 });
    };
    await settled();
    await openFund(id);
    await settled();

    expect((await site.open(fundPath(id), "second")).status).toBe(200);
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "5" });
    await site.click(named("button", "Review deposit"));
    await shown(text("This page is catching up; nothing more to send yet.")).toMatchObject({ visible: true });
    await shown(named("region", "Review vault action")).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
  it("a deposit the balance already counts moves on at once, and a withdrawal from Settings starts no wait", async () => {
    const id = await createProject("Counted");
    await site.vault({ projectId: id });
    await pooled(id);
    const reads = await holdReads(id);
    await reads("0");
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await sendDeposit();
    await reads("5000000");
    await openFund(id);
    await site.finalize();
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Check transaction"));
    await shown(named("button", "Check transaction")).toMatchObject({ count: 0 });
    await shown(moneyIn()).toMatchObject({ visible: true });
    await shown(text("Your deposit is in.")).toMatchObject({ count: 0 });

    await site.walletAccount(6);
    await reads("0");
    expect((await site.open(`/projects/${encodeURIComponent(id)}/manage`)).status).toBe(200);
    const card: Target = { label: "Fund or withdraw ·", exact: false };
    await site.click(named("button", "Connect Anvil Wallet", { within: card }));
    await site.click(field("Withdraw free funds"));
    await site.fill(field("Token amount"), "1");
    await site.click(named("button", "Review withdrawal", { within: card }));
    await site.click(named("button", "Confirm withdrawal in wallet", { within: card }));
    await shown(named("button", "Check transaction", { within: card })).toMatchObject({ visible: true });
    await reads("5000000");
    await openFund(id);
    await site.finalize();
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Check transaction"));
    await shown(named("button", "Check transaction")).toMatchObject({ count: 0 });
    await shown(text("Your deposit is in.")).toMatchObject({ count: 0 });
    await shown(steps).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/settlement/vaultSnapshots.md, "A page that asks for money can read a vault's latest totals, which are never stored or shown as funds"
  it("a deposit that is not final yet is told to the owner in another tab", async () => {
    const id = await createProject("Arriving");
    await site.vault({ projectId: id });
    await pooled(id);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await sendDeposit();
    expect(await walletSends()).toBe(2);
    await latestShows(id);
    expect((await site.open(fundPath(id), "second")).status).toBe(200);
    await shown(arrived).toMatchObject({ visible: true });
    expect((await site.read(arrived)).text).toMatch(/^A deposit of 5 /u);
    for (const gone of [steps, anyDepositForm, named("button", "Connect", { exact: false }), text(`${monthName(0)} is funded`), text("Ready for")]) await shown(gone).toMatchObject({ count: 0 });
    await fits();
    await site.click(named("button", "Check again"));
    await shown(arrived).toMatchObject({ visible: true });
    expect(await walletSends()).toBe(2);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a review open in Settings sends nothing while another deposit is not final, and opens again once it is", async () => {
    const id = await createProject("Crossing");
    await site.vault({ projectId: id });
    await pooled(id);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    const review = named("region", "Review vault action");
    const confirm = named("button", "Confirm deposit in wallet");
    const within: Target = { label: "Fund or withdraw ·", exact: false };
    expect((await site.open(`/projects/${encodeURIComponent(id)}/manage`)).status).toBe(200);
    await site.click(named("button", "Connect Anvil Wallet", { within }));

    expect((await site.open(fundPath(id), "second")).status).toBe(200);
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Review deposit"));
    await site.click(named("button", "Approve", { exact: false, within: review }));
    await shown(confirm).toMatchObject({ visible: true });
    await site.fill(field("Token amount"), "3");
    await site.click(named("button", "Review deposit"));
    await shown(confirm).toMatchObject({ visible: true });

    await site.tab("main");
    await site.fill(field("Token amount"), "2");
    await site.click(named("button", "Review deposit", { within }));
    await shown(confirm).toMatchObject({ visible: true });
    await site.tab("second");
    await site.click(confirm);
    await expect.poll(walletSends, { timeout: 30_000 }).toBe(2);

    await site.tab("main");
    await site.click(confirm);
    await shown(arrived).toMatchObject({ visible: true });
    expect((await site.read(arrived)).text).toMatch(/^A deposit of 3 /u);
    await shown(review).toMatchObject({ count: 0 });
    await site.click(named("button", "Check again", { within }));
    await shown(arrived).toMatchObject({ visible: true });
    await shown(review).toMatchObject({ count: 0 });
    expect(await walletSends()).toBe(2);
    await site.finalize();
    await site.click(named("button", "Check again", { within }));
    await shown(confirm).toMatchObject({ visible: true });
    await shown(arrived).toMatchObject({ count: 0 });
    expect(await walletSends()).toBe(2);
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a deposit form in use stays while the balance is read again", async () => {
    const id = await createProject("Used");
    await site.vault({ projectId: id });
    await pooled(id);
    const reads = await holdReads(id);
    await reads("0");
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.fill(field("Token amount"), "3");
    const totals = `/api/v1/payments/projects/${id}/vault`;
    const { body } = await site.fetch("GET", totals);
    await site.serve(totals, 200, JSON.parse(JSON.stringify(body).replaceAll('"freeBalance":"0"', '"freeBalance":"5000000"')));
    await site.clock(new Date(Date.now() + 3_600_000).toISOString());
    await site.refocus();
    await shown(text("You can review once it is.")).toMatchObject({ visible: true });
    await shown(field("Token amount")).toMatchObject({ value: "3" });
    await shown(named("button", "Review deposit")).toMatchObject({ disabled: true });
    await shown(steps).toMatchObject({ count: 0 });
  });

  const started = async (id: string, vault: string, free: string) => {
    await site.sql("INSERT INTO vault_month_starts(project_id,network,vault,period,free_balance,total_gross_withdrawn,block_number,block_time,observed_at) VALUES(?,'base-mainnet',?,?,?,'0','1',?,?)", id, vault, cycleText(0), free, `${cycleText(0)}-01T00:10:00.000Z`, new Date().toISOString());
    await site.sql("UPDATE vault_snapshots SET total_deposited = ?, free_balance = ? WHERE project_id = ?", free, free, id);
  };

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("once this month is funded the next one is offered, not demanded", async () => {
    const id = await createProject("Topped");
    const deployed = await site.vault({ projectId: id });
    await pooled(id);
    await started(id, deployed.vault, "5000000");
    await openFund(id);
    await shown(named("heading", `${monthName(0)} is funded.`)).toMatchObject({ visible: true });
    await shown(text("You can stop here and come back before")).toMatchObject({ visible: true });
    await shown(named("heading", `Deposit for ${monthName(1)}`)).toMatchObject({ visible: true });
    await shown(text(`5 USDC more for ${monthName(1)}`, true)).toMatchObject({ visible: true });
    await fits();
  });

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("money that is in says when it counts, and funds the month at once from then on", async () => {
    const id = await createProject("Checked");
    await site.vault({ projectId: id });
    await pooled(id);
    await site.sql("UPDATE vault_snapshots SET total_deposited = '5000000', free_balance = '5000000' WHERE project_id = ?", id);
    await openFund(id);
    await shown(moneyIn()).toMatchObject({ visible: true });
    await shown(text(`Ready for ${monthName(0)}`)).toMatchObject({ count: 0 });
    await shown(text(`${monthName(0)} is funded`)).toMatchObject({ count: holdingCounts() ? 1 : 0 });
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it.each([
    { free: "0", counts: false },
    { free: "5000000", counts: true },
  ])("a deposit sent from Settings that becomes final here is not asked for again (%o)", async ({ free, counts }) => {
    const id = await createProject(`Elsewhere ${free}`);
    await site.vault({ projectId: id });
    await pooled(id);
    const reads = await holdReads(id);
    await reads("0");
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    expect((await site.open(`/projects/${encodeURIComponent(id)}/manage`)).status).toBe(200);
    const within: Target = { label: "Fund or withdraw ·", exact: false };
    await site.click(named("button", "Connect Anvil Wallet", { within }));
    await site.fill(field("Token amount"), "5");
    await site.click(named("button", "Review deposit", { within }));
    await site.click(named("button", "Approve", { exact: false, within: named("region", "Review vault action") }));
    await site.click(named("button", "Confirm deposit in wallet"));
    await shown(named("button", "Check transaction", { within })).toMatchObject({ visible: true });
    await expect.poll(async () => (await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction").length, { timeout: 30_000 }).toBeGreaterThan(1);
    await reads(free);
    await openFund(id);
    await site.finalize();
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Check transaction"));
    const counted = () => shown(moneyIn()).toMatchObject({ visible: true });
    await shown(named("button", "Check transaction")).toMatchObject({ count: 0 });
    if (counts) {
      await counted();
      await shown(text("Your deposit is in.")).toMatchObject({ count: 0 });
      return;
    }
    for (const reload of [false, true]) {
      if (reload) await openFund(id);
      await shown(text("Your deposit is in. The amounts here update once the vault's balance is read again.")).toMatchObject({ visible: true });
      await shown(named("button", "Check again")).toMatchObject({ visible: true, disabled: false });
      await shown(anyDepositForm).toMatchObject({ count: 0 });
      await shown(steps).toMatchObject({ count: 0 });
    }
    await reads("5000000");
    await openFund(id);
    await counted();
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("totals observed after the deposit end the wait even when the server's clock is behind", async () => {
    const id = await createProject("Skewed");
    await site.vault({ projectId: id });
    await pooled(id);
    const reads = await holdReads(id);
    await reads("0");
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await sendDeposit();
    await site.finalize();
    await site.click(named("button", "Check transaction"));
    await shown(text("Your deposit is in.")).toMatchObject({ visible: true });
    const path = `/api/v1/payments/projects/${id}/vault`;
    const totals = (await site.fetch("GET", path)).body as { readonly snapshots: ReadonlyArray<Manifest> };
    const server = Date.now() - 3_600_000;
    const observed = (ageMs: number) => site.serve(path, 200, { ...totals, servedAt: new Date(server).toISOString(), snapshots: totals.snapshots.map((snapshot) => ({ ...snapshot, observedAt: new Date(server - ageMs).toISOString() })) });
    await site.clock(new Date(Date.now() + 300_000).toISOString());
    await observed(600_000);
    await openFund(id);
    await shown(text("Your deposit is in.")).toMatchObject({ visible: true });
    await shown(steps).toMatchObject({ count: 0 });
    await observed(0);
    await openFund(id);
    await shown(steps).toMatchObject({ visible: true });
    await shown(text("Your deposit is in.")).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("a balance marked stale asks for nothing", async () => {
    const id = await createProject("Stale");
    const deployed = await site.vault({ projectId: id });
    await pooled(id);
    const at = new Date().toISOString();
    const snapshot = { projectId: id, network: "base-mainnet", chain: "base", vault: deployed.vault, assetAddress: deployed.asset, assetDecimals: 6, totalDeposited: "0", totalPaid: "0", totalPayoutFees: "0", totalGrossWithdrawn: "0", totalWithdrawalFees: "0", freeBalance: "0", reservedPrincipal: "0", reservedFees: "0", reserved: "0", accruedFees: "0", blockNumber: "1", blockTime: at, observedAt: at };
    const totals = (changed: Manifest) => site.serve(`/api/v1/payments/projects/${id}/vault`, 200, { projectId: id, snapshots: [{ ...snapshot, ...changed }], staleAfterMs: 600_000, servedAt: at });
    for (const changed of [{ observedAt: new Date(Date.now() - 3_600_000).toISOString() }, { freeBalance: "5000000" }]) {
      await totals(changed);
      await openFund(id);
      await shown(text("The vault's balance is being read, so nothing is asked for yet.")).toMatchObject({ visible: true });
      await shown(steps).toMatchObject({ count: 0 });
      await shown(anyDepositForm).toMatchObject({ count: 0 });
    }
    await totals({});
    await openFund(id);
    await shown(anyDepositForm).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("the amounts move on when a new month starts", async () => {
    const id = await createProject("Turning");
    await site.vault({ projectId: id });
    await pooled(id);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    const turn = cycleOf(1).getTime();
    await site.clock(new Date(turn - 60_000).toISOString());
    await openFund(id);
    await shown(named("heading", `Deposit for ${monthName(0)}`)).toMatchObject({ visible: true });
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(named("button", "Review deposit")).toMatchObject({ visible: true, disabled: false });
    await site.clock(new Date(turn).toISOString());
    await site.click(named("button", "Review deposit"));
    await shown(text("A new month has started, so the amounts were updated.", true)).toMatchObject({ visible: true });
    await shown(named("heading", `Deposit for ${monthName(1)}`)).toMatchObject({ visible: true });
    await shown(named("region", "Review vault action")).toMatchObject({ count: 0 });
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.fill(field("Token amount"), "4");
    await shown(text("A new month has started, so the amounts were updated.", true)).toMatchObject({ count: 0 });
    expect((await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction")).toEqual([]);
  });

  // spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
  it("a refused save keeps the typed amount", async () => {
    await site.allow("^409 PUT /api/v1/projects/", "^console Failed to load resource: the server responded with a status of 409");
    const id = await createProject("Contested");
    await openFund(id);
    await site.fill(field("Amount a month (USDC)"), "7");
    await rewrite(id, (manifest) => ({ ...manifest, description: "Someone else reworded this project meanwhile, with the same rules." }));
    await site.click(named("button", "Save amount"));
    await shown(named("alert")).toMatchObject({ visible: true });
    await shown(field("Amount a month (USDC)")).toMatchObject({ value: "7" });
    await site.click(named("button", "Save amount"));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "The page shows the first unfinished step"
  it("wallets that cannot be read are said to be unread", async () => {
    await site.allow("^503 GET /api/v1/payments/me", "^console Failed to load resource: the server responded with a status of 503");
    const id = await createProject("Unread");
    await pooled(id);
    await site.serve("/api/v1/payments/me", 503, { error: "unavailable", message: "Payments are unavailable." });
    await openFund(id);
    await shown(text("Your saved wallets could not be read, so the next step is not known yet.")).toMatchObject({ visible: true });
    await shown(named("button", "Connect")).toMatchObject({ count: 0 });
    await site.unserve("/api/v1/payments/me");
    await site.click(named("button", "Retry"));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });
  });
});

const activated = (id: string) => rewrite(id, (manifest) => ({ ...manifest, status: "active" }), "Activated");

const paused = (id: string) => rewrite(id, (manifest) => ({ ...manifest, status: "paused" }));

const sponsored = async (name: string, reward?: Manifest) => {
  const id = await createProject(name);
  const deployed = await site.vault({ projectId: id });
  await pooled(id, reward);
  await activated(id);
  await signOut(owner.login);
  await site.wallets({ evm: { name: "Anvil Wallet" } });
  return { id, ...deployed };
};

const main = named("main");
const thanks = text("Thank you. The pool now holds your deposit.");
const lockLine = text("The owner still has to lock the month before it counts.", true);
const closedToSponsors = text("This project is not open for funding yet.");
const span = (first: number, last: number) => `${monthName(first)} to ${monthName(last)}`;
const noRefund = "Depositors have no refund right.";

const review = named("region", "Review vault action");
const pausedNow = "This project was paused or closed, so it takes no deposits now. No new deposit was sent.";
const walletPrompts = async () => (await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction" || asked.method === "wallet_sendCalls");

async function stopped(message: string) {
  await shown(text(message)).toMatchObject({ visible: true });
  await shown(closedToSponsors).toMatchObject({ visible: true });
  for (const absent of [review, field("Token amount"), named("button", "Connect", { exact: false }), text(noRefund)]) await shown(absent).toMatchObject({ count: 0 });
  expect(await walletPrompts()).toEqual([]);
}

async function openLink(id: string, months?: string) {
  expect((await site.open(`${fundPath(id)}${months === undefined ? "" : `?months=${months}`}`)).status).toBe(200);
  await shown(named("heading", "Fund ", { level: 1, exact: false })).toMatchObject({ visible: true });
}

// spec/frontend/fundPool.md, "Every way into a pool leads to this page"
// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"
describe("Pools stand only on networks where they are paid", () => {
  const onEthereum = (id: string, deployments: ReadonlyArray<Manifest>) =>
    rewrite(id, (manifest) => ({
      ...manifest,
      rewardAsset: { network: "ethereum", chainId: "1", cluster: null, kind: "stablecoin", address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6, verifiedAt: "2026-11-01T00:00:00.000Z" },
      reward: { ...(manifest.reward as Manifest), chain: "ethereum" },
      escrow: { schemaVersion: "1", feeBasisPoints: 200, withdrawalFeeBasisPoints: 200, feeMode: "deduct-from-gross", effectiveCycle: cycleText(0), chain: "ethereum", deployments },
    }));
  const notPaid = text("Pools are not paid on Ethereum. Choose another network.", true);
  const managePath = (id: string) => `/projects/${encodeURIComponent(id)}/manage`;

  // spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
  it("a pool saved on Ethereum starts over at the amount, on a network that is paid", async () => {
    const id = await createProject("Elsewhere Net");
    await pooled(id);
    await onEthereum(id, []);
    await openFund(id);
    await shown(text("Step 1", true)).toMatchObject({ visible: true });
    await shown(notPaid).toMatchObject({ visible: true });
    expect((await site.read(field("Network"))).text).toContain("Choose a network");
    expect((await site.read(field("Network"))).text).not.toContain("Ethereum");
    await shown(named("button", "Connect", { exact: false })).toMatchObject({ count: 0 });
    await fits();
    const before = await latest(id);
    await site.click(named("button", "Save amount"));
    await shown(field("Network")).toMatchObject({ focused: true });
    expect((await latest(id)).revision).toBe(before.revision);
    await site.select(field("Network"), "Base");
    await shown(notPaid).toMatchObject({ count: 0 });
    await site.click(named("button", "Save amount"));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });
    expect((await latest(id)).manifest.reward).toMatchObject({ kind: "monthly-pool", chain: "base", monthlyCapMinor: "5000000" });
  });

  // spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
  it("Settings still saves another change of a project whose pool is on Ethereum", async () => {
    const id = await createProject("Kept Net");
    await pooled(id);
    await onEthereum(id, []);
    await site.open(managePath(id));
    await shown(named("button", "Publish changes")).toMatchObject({ visible: true });
    await site.click(text("Monthly rewards", true));
    await shown(notPaid).toMatchObject({ visible: true });
    expect((await site.read(field("Network"))).text).not.toContain("Ethereum");
    await site.fill(field("Short description"), "Keeps its engine fast on every network.");
    await site.click(named("button", "Publish changes"));
    await expect.poll(async () => (await latest(id)).manifest.headline, { timeout: 30_000 }).toBe("Keeps its engine fast on every network.");
    expect((await latest(id)).manifest.reward).toMatchObject({ chain: "ethereum", monthlyCapMinor: "5000000" });
  });

  // spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"
  it("a vault on Ethereum is named, and its owner is sent to Settings for the money", async () => {
    const id = await createProject("Stranded");
    const deployed = await site.vault({ projectId: id });
    await pooled(id);
    const recorded = ((await latest(id)).manifest.escrow as { readonly deployments: ReadonlyArray<Manifest> }).deployments[0] ?? {};
    await onEthereum(id, [{ ...recorded, network: "ethereum", vault: deployed.vault }]);
    await openFund(id);
    await shown(text("This project's vault is on Ethereum, and pools are not paid there.")).toMatchObject({ visible: true });
    await shown(named("link", "withdraw the money in Settings")).toMatchObject({ visible: true, href: managePath(id) });
    for (const gone of [steps, anyDepositForm, named("button", "Save amount")]) await shown(gone).toMatchObject({ count: 0 });
    await fits();
  });
});

describe("Every way into a pool leads to this page", () => {
  const settingsPath = (id: string) => `/projects/${encodeURIComponent(id)}/manage`;
  const start = named("region", "Monthly pool");
  const startLink = named("link", "Set up a paid pool", { within: start });
  const setupBox = named("region", "Setup", { exact: false });
  const creationForm = named("region", "Set up project vault");
  const fundPool = named("link", "Fund pool");
  const openSettings = async (id: string) => {
    await site.open(settingsPath(id));
    await shown(named("button", "Publish changes")).toMatchObject({ visible: true });
    await shown(text("Check details", true)).toMatchObject({ visible: true });
  };
  const accessReads = async (id: string) => (await site.sent()).filter((each) => each.path.startsWith("/api/v1/project-setup/") && each.path.includes(id)).length;
  const withoutVault = (id: string) =>
    rewrite(id, (manifest) => ({ ...manifest, escrow: { schemaVersion: "1", feeBasisPoints: 200, withdrawalFeeBasisPoints: 200, feeMode: "deduct-from-gross", effectiveCycle: cycleText(0), chain: "base", deployments: [] } }));

  // spec/frontend/fundPool.md, "Every way into a pool leads to this page"; spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
  it("Settings leads a project without a vault to the page, and keeps its own controls once there is one", async () => {
    const id = await createProject("Entered");
    await shown(fundPool).toMatchObject({ count: 1, href: fundPath(id) });
    await openSettings(id);
    await shown(startLink).toMatchObject({ visible: true, href: fundPath(id) });
    await shown({ text: "This project is points only.", within: start }).toMatchObject({ visible: true });
    await shown(named("link", "Fund pool", { within: setupBox })).toMatchObject({ visible: true, href: fundPath(id) });
    expect((await site.box(startLink))?.top).toBeLessThan((await site.box(field("Short description")))?.top ?? 0);
    await fits();

    await pooled(id);
    await withoutVault(id);
    await openSettings(id);
    await shown(startLink).toMatchObject({ visible: true, href: fundPath(id) });
    await shown({ text: "The monthly amount is saved. The pool has no vault yet.", within: start }).toMatchObject({ visible: true });
    await shown(named("link", "Fund pool", { within: setupBox })).toMatchObject({ visible: true, href: fundPath(id) });
    for (const gone of [creationForm, { label: "Set up your vault" }, named("button", "Set up vault"), named("region", "Project escrow")]) await shown(gone).toMatchObject({ count: 0 });
    await site.click(startLink);
    await at(fundPath(id));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });

    await site.vault({ projectId: id });
    await pooled(id);
    await openSettings(id);
    await shown({ label: "Fund or withdraw ·", exact: false }).toMatchObject({ visible: true });
    await shown(text("Auto-pay")).toMatchObject({ visible: true });
    for (const gone of [start, creationForm, { label: "Set up your vault" }]) await shown(gone).toMatchObject({ count: 0 });
    await shown(named("link", "Fund pool", { within: setupBox })).toMatchObject({ count: 1 });

    await rewrite(id, ({ reward, ...manifest }) => ({ ...manifest, reward: { ...(reward as Manifest), monthlyCapMinor: "0", monthlyCapDisplay: "0 USDC", cycleCaps: [] } }));
    await openSettings(id);
    await shown(text("No paid pool", true)).toMatchObject({ visible: true });
    for (const gone of [start, named("link", "Fund pool", { within: setupBox })]) await shown(gone).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "Every way into a pool leads to this page"
  it("the project's navigation and the vault's start are for the people who can use them", async () => {
    await site.allow(refusedLoads, "^403 GET /api/v1/project-vaults/");
    const id = await createProject("Shared");
    await pooled(id);
    await rewrite(id, (manifest) => ({ ...manifest, status: "active" }), "Activated");
    const projectPath = `/projects/${encodeURIComponent(id)}`;
    const heading = named("heading", "Shared", { level: 1 });
    await site.open(projectPath);
    await shown(heading).toMatchObject({ visible: true });
    await shown(fundPool).toMatchObject({ visible: true, href: fundPath(id) });
    await fits();

    await signOut(owner.login);
    await site.open(projectPath);
    await shown(heading).toMatchObject({ visible: true });
    await shown(named("navigation", "Project navigation")).toMatchObject({ count: 0 });

    const before = await accessReads(id);
    await signIn(helper.login, projectPath);
    await shown(heading).toMatchObject({ visible: true });
    await shown(named("heading", "Payment history")).toMatchObject({ visible: true });
    await shown(named("link", "Sign in", { exact: false })).toMatchObject({ count: 0 });
    await shown(named("navigation", "Project navigation")).toMatchObject({ count: 0 });
    expect(await accessReads(id)).toBe(before);

    await site.permission(`${owner.login}/shared`, helper.login, "write");
    await openSettings(id);
    await shown({ text: "can set up its vault.", within: start }).toMatchObject({ visible: true });
    await shown(startLink).toMatchObject({ count: 0 });
    await shown(named("link", "Fund pool", { within: setupBox })).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "Every way into a pool leads to this page"; spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
  it("a prize vault does not hide the way into the project's own pool", async () => {
    const id = await createProject("Prized");
    const deployed = await site.vault({ projectId: id });
    await pooled(id);
    await rewrite(id, ({ escrow, ...manifest }) => {
      const kept = escrow as Manifest & { readonly deployments: ReadonlyArray<Manifest> };
      return { ...manifest, escrow: { ...kept, deployments: kept.deployments.map((each) => ({ ...each, kind: "prize" })) } };
    });
    expect(JSON.stringify((await latest(id)).manifest)).toContain(deployed.vault);
    await openSettings(id);
    await shown(startLink).toMatchObject({ visible: true, href: fundPath(id) });
    await shown(named("link", "Fund pool", { within: setupBox })).toMatchObject({ visible: true });
    await shown(named("region", "Project escrow")).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "Every way into a pool leads to this page"
  it("a project created with an amount is sent straight to its pool", async () => {
    const id = await createProject("Paid", "5");
    await shown(fundPool).toMatchObject({ count: 1, visible: true, href: fundPath(id) });
    await shown(named("link", "Fund", { exact: false, within: setupBox })).toMatchObject({ count: 0 });
    await site.click(fundPool);
    await at(fundPath(id));
    await shown(text("Step 2", true)).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "Every way into a pool leads to this page"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
  it("an existing vault is recovered on the page", async () => {
    const id = await createProject("Recovered");
    await pooled(id, startingNextMonth);
    await withoutVault(id);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await site.walletAccount(6);
    const wallet = String((await site.walletAddresses()).evm).toLowerCase();
    await openFund(id);
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Confirm this wallet"));
    await shown(text("Step 3", true)).toMatchObject({ visible: true });

    const { revision, manifest } = await latest(id);
    const { reward } = manifest as { readonly reward: { readonly monthlyCapMinor: string; readonly monthlyCapDisplay: string } };
    const creation = creationOf({ owner: wallet, projectDigest: registryProjectDigest(id), asset: usdc, bounty: false, monthlyCap: 5_000_000n, automatic: true });
    if (creation === undefined) throw new Error("no creation");
    await openFund(id);
    await shown(text("Step 3", true)).toMatchObject({ visible: true });
    await site.click(text("Having trouble?", true));
    const review = { payoutPolicy: "ordinary", family: "evm", network: "base-mainnet", owner: wallet, asset: usdc, cap: reward.monthlyCapMinor, capDisplay: reward.monthlyCapDisplay, automatic: true, chainId: "8453", existingVault: `0x${"ab".repeat(20)}`, transaction: { from: wallet, to: factory, data: createVaultCalldata(creation), value: "0x0" } };
    await site.serve(vaultPath(id), 200, { revision, networks: ["base-mainnet"], review });
    await site.click(named("button", "Recover existing vault"));
    await shown(field("Creation transaction hash")).toMatchObject({ visible: true });
    await site.fill(field("Creation transaction hash"), `0x${"1".repeat(64)}`);

    const deployed = await site.vault({ projectId: id });
    await rewrite(id, (recorded) => ({ ...recorded, rewardAsset: { ...(recorded.rewardAsset as Manifest), address: deployed.asset } }));
    await site.serve(vaultPath(id), 200, { status: "registered", deployment: {}, project: {}, revision: (await latest(id)).revision, notice: "Vault registered." });
    await site.click(named("button", "Check vault registration"));
    await shown(text("Step 4 of 4", true)).toMatchObject({ visible: true });
    expect((await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction")).toEqual([]);
  });
});

describe("A sponsor deposits from a link", () => {
  // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"
  it("a signed-out sponsor deposits from the link", async () => {
    const { id } = await sponsored("Gifted", startingNextMonth);
    const reads = await holdReads(id);
    await reads("0");
    await openLink(id, "3");
    await shown(named("heading", "Fund Gifted's pool", { level: 1 })).toMatchObject({ visible: true });
    await shown(text(`15 USDC for ${span(1, 3)}`, true)).toMatchObject({ visible: true });
    await shown(text("5 USDC a month on Base", true)).toMatchObject({ visible: true });
    const { manifest } = await latest(id);
    const { deployments } = manifest.escrow as { readonly deployments: ReadonlyArray<{ readonly owner: string }> };
    await shown({ ...named("group", "Vault owner"), within: main }).toMatchObject({ text: deployments[0]?.owner });
    await shown(text("Deposit by ")).toMatchObject({ visible: true });
    await shown(text(noRefund)).toMatchObject({ visible: true });
    await shown(lockLine).toMatchObject({ count: 0 });
    for (const control of [named("link", "Sign in", { exact: false, within: main }), named("button", "Save amount"), field("Amount a month (USDC)"), named("button", "Create vault", { exact: false }), named("switch"), named("button", "lock", { exact: false }), named("button", "Copy link"), steps]) await shown(control).toMatchObject({ count: 0 });
    await fits();

    await sendDeposit();
    expect((await site.walletAsked()).filter((asked) => asked.method === "eth_sendTransaction")).toHaveLength(2);
    await site.finalize();
    await site.click(named("button", "Check transaction"));
    await shown(thanks).toMatchObject({ visible: true });
    await shown(text(`${monthName(0)} is funded`)).toMatchObject({ count: 0 });
    const sentHash = (await site.read(named("group", "Transaction"))).text;
    expect(sentHash).toMatch(/^0x[0-9a-f]{64}$/u);
    for (const reload of [false, true]) {
      if (reload) await openLink(id, "3");
      await shown(thanks).toMatchObject({ visible: true });
      await shown(named("group", "Transaction")).toMatchObject({ text: sentHash });
      await shown(named("link", "View on explorer", { exact: false })).toMatchObject({ href: `https://basescan.org/tx/${sentHash}` });
      await shown(anyDepositForm).toMatchObject({ count: 0 });
      await shown(text(`15 USDC for ${span(1, 3)}`)).toMatchObject({ count: 0 });
      await shown(named("button", "Make another deposit")).toMatchObject({ count: 0 });
    }
    await fits();
    await reads("15000000");
    await openLink(id, "3");
    await shown(text(`${span(1, 3)} are covered. You can still add to the pool.`, true)).toMatchObject({ visible: true });
    await shown(thanks).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
  it("the link's months decide the amount the form arrives with", async () => {
    const { id } = await sponsored("Counted", startingNextMonth);
    for (const [months, amount, named_] of [["3", "15", span(1, 3)], [undefined, "5", monthName(1)], ["2", "5", monthName(1)], ["many", "5", monthName(1)]] as const) {
      await openLink(id, months);
      await shown(text(`${amount} USDC for ${named_}`, true)).toMatchObject({ visible: true });
      await site.click(named("button", "Connect Anvil Wallet"));
      await shown(field("Token amount")).toMatchObject({ value: amount });
    }
  });

  // spec/frontend/fundPool.md, "The owner sees every step, a sponsor only a deposit into an active project's vault"
  it("a paused project or one without a vault takes no sponsor money", async () => {
    const id = await createProject("Resting");
    await pooled(id);
    await activated(id);
    await signOut(owner.login);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    const closed = async () => {
      await openLink(id, "1");
      await shown(closedToSponsors).toMatchObject({ visible: true });
      await shown(named("link", "Sign in with GitHub", { within: main })).toMatchObject({ visible: true });
      await shown(named("button", "Connect", { exact: false })).toMatchObject({ count: 0 });
      await shown(anyDepositForm).toMatchObject({ count: 0 });
      await fits();
    };
    await closed();
    await site.vault({ projectId: id });
    await openLink(id, "1");
    await shown(anyDepositForm).toMatchObject({ visible: true });
    await paused(id);
    await closed();
  });

  // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
  it("a month without an amount takes no sponsor money", async () => {
    const { id } = await sponsored("Unpriced", { cycleCaps: [{ cycleId: cycleText(0), monthlyCapMinor: "0" }, { cycleId: cycleText(1), monthlyCapMinor: "0" }] });
    await openLink(id, "1");
    await shown(text(`It has no monthly amount for ${monthName(1)}.`)).toMatchObject({ visible: true });
    await shown(text("covered")).toMatchObject({ count: 0 });
    await shown(named("button", "Connect", { exact: false })).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
  it("a covered month suggests no deposit", async () => {
    const { id } = await sponsored("Covered", startingNextMonth);
    await site.sql("UPDATE vault_snapshots SET total_deposited = '5000000', free_balance = '5000000' WHERE project_id = ?", id);
    await openLink(id, "1");
    await shown(text(`${monthName(1)} is covered. You can still add to the pool.`, true)).toMatchObject({ visible: true });
    await shown(text(`${monthName(0)} is funded`)).toMatchObject({ count: 0 });
    await shown(text("Deposit by ")).toMatchObject({ count: 0 });
    await fits();
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "" });
  });

  // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
  it("a vault with locks says what the owner still has to do until holding the money is enough", async () => {
    const { id } = await sponsored("Locking", startingNextMonth);
    const path = "/api/v1/pool-funding";
    const body = JSON.stringify((await site.fetch("GET", path)).body);
    expect(body).toContain('"openPledgedGross":null');
    await site.serve(path, 200, JSON.parse(body.replaceAll('"openPledgedGross":null', '"openPledgedGross":"0"')));
    await openLink(id, "1");
    await shown(lockLine).toMatchObject({ count: holdingCounts() ? 0 : 1 });
    await shown(text("then come back at that time to lock")).toMatchObject({ count: 0 });
    await sendDeposit();
    await site.finalize();
    await site.click(named("button", "Check transaction"));
    await shown(thanks).toMatchObject({ visible: true });
    await shown(lockLine).toMatchObject({ count: holdingCounts() ? 0 : 1 });
  });

  // spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a second person with the link is told of a deposit that is not final", async () => {
    const { id } = await sponsored("Shared Link", startingNextMonth);
    await openLink(id, "1");
    await sendDeposit();
    expect(await walletSends()).toBe(2);
    await latestShows(id);
    expect((await site.open(`${fundPath(id)}?months=1`, "second")).status).toBe(200);
    await shown(arrived).toMatchObject({ visible: true });
    for (const gone of [text(`5 USDC for ${monthName(1)}`), text("Deposit by "), anyDepositForm, named("button", "Connect", { exact: false }), text("covered"), text(`${monthName(0)} is funded`)]) await shown(gone).toMatchObject({ count: 0 });
    await fits();
    await site.click(named("button", "Check again"));
    await shown(arrived).toMatchObject({ visible: true });
    expect(await walletSends()).toBe(2);
  });

  // spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"
  it("a page that could not read the arrived deposit still opens no review for a second one", async () => {
    const { id } = await sponsored("Unseen", startingNextMonth);
    await latestUnread(id);
    await openLink(id, "1");
    await sendDeposit();
    expect((await site.open(`${fundPath(id)}?months=1`, "second")).status).toBe(200);
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "5" });
    await site.click(named("button", "Review deposit"));
    await shown(arrived).toMatchObject({ visible: true });
    await shown(named("region", "Review vault action")).toMatchObject({ count: 0 });
    expect(await walletSends()).toBe(2);
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
  it("a sponsor is not asked for money the vault already holds or for a balance that is old", async () => {
    const { id } = await sponsored("Twice", startingNextMonth);
    await latestUnread(id);
    const reads = await holdReads(id);
    await reads("0");
    await openLink(id, "1");
    await sendDeposit();
    await site.finalize();
    await site.click(named("button", "Check transaction"));
    await shown(thanks).toMatchObject({ visible: true });
    expect((await site.open(`${fundPath(id)}?months=1`, "second")).status).toBe(200);
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "5" });
    await site.click(named("button", "Review deposit"));
    await shown(text("This page is catching up; nothing more to send yet.")).toMatchObject({ visible: true });
    await shown(named("region", "Review vault action")).toMatchObject({ count: 0 });

    const totals = `/api/v1/payments/projects/${id}/vault`;
    const { body } = await site.fetch("GET", totals);
    await site.serve(totals, 200, JSON.parse(JSON.stringify(body).replaceAll('"freeBalance":"0"', '"freeBalance":"5000000"')));
    expect((await site.open(`${fundPath(id)}?months=1`, "second")).status).toBe(200);
    await shown(text("The vault's balance is being read, so nothing is asked for yet.")).toMatchObject({ visible: true });
    await shown(anyDepositForm).toMatchObject({ count: 0 });
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it("a project paused while the form is open takes no deposit", async () => {
    const { id } = await sponsored("Halted", startingNextMonth);
    await openLink(id, "1");
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "5" });
    await paused(id);
    await site.refocus();
    await stopped(pausedNow);
    await fits();

    await activated(id);
    await openLink(id, "1");
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(named("button", "Review deposit")).toMatchObject({ visible: true, disabled: false });
    await paused(id);
    await site.click(named("button", "Review deposit"));
    await stopped(pausedNow);
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it("a project paused while a review is open asks the wallet for nothing", async () => {
    const { id } = await sponsored("Halting", startingNextMonth);
    await openLink(id, "1");
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Review deposit"));
    await shown(named("button", "Approve", { exact: false, within: review })).toMatchObject({ visible: true, disabled: false });
    await paused(id);
    await site.click(named("button", "Approve", { exact: false, within: review }));
    await stopped(pausedNow);
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it("a monthly amount changed while a review is open closes the review and shows the new amount", async () => {
    const { id } = await sponsored("Repriced", startingNextMonth);
    await openLink(id, "1");
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Review deposit"));
    await shown(named("button", "Approve", { exact: false, within: review })).toMatchObject({ visible: true, disabled: false });
    await pooled(id, { monthlyCapMinor: "7000000", monthlyCapDisplay: "$7", ...startingNextMonth });
    await activated(id);
    await site.click(named("button", "Approve", { exact: false, within: review }));
    await shown(text("This project's monthly amount changed. No new deposit was sent. Check the amount again before you deposit.")).toMatchObject({ visible: true });
    await shown(review).toMatchObject({ count: 0 });
    await shown(text(`7 USDC for ${monthName(1)}`, true)).toMatchObject({ visible: true });
    await shown(field("Token amount")).toMatchObject({ value: "7" });
    expect(await walletPrompts()).toEqual([]);
    await fits();
    await site.click(named("button", "Review deposit"));
    await shown(named("button", "Approve", { exact: false, within: review })).toMatchObject({ visible: true, disabled: false });
    await shown(text("This project's monthly amount changed.")).toMatchObject({ count: 0 });
    await site.click(named("button", "Approve", { exact: false, within: review }));
    await site.click(named("button", "Confirm deposit in wallet"));
    await shown(text("Sent, no need to send it again")).toMatchObject({ visible: true });
    await shown(text("This project's monthly amount changed.")).toMatchObject({ count: 0 });
  });

  // spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
  it("a replaced vault stops the deposit, and a project that cannot be read can be tried again", async () => {
    const { id } = await sponsored("Swapped", startingNextMonth);
    await openLink(id, "1");
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Review deposit"));
    const approve = named("button", "Approve", { exact: false, within: review });
    await shown(approve).toMatchObject({ visible: true, disabled: false });
    await site.allow(`^503 GET /api/v1/projects/${id}`, "^console Failed to load resource: the server responded with a status of 503");
    await site.fail("GET", `/api/v1/projects/${id}`, 503, { error: "unavailable", message: "Unavailable." });
    await site.click(approve);
    await shown(text("The project could not be read, so nothing was sent. Try again.")).toMatchObject({ visible: true });
    expect(await walletPrompts()).toEqual([]);
    await site.unfail("GET", `/api/v1/projects/${id}`);
    await rewrite(id, (manifest) => {
      const escrow = manifest.escrow as { readonly deployments: ReadonlyArray<Manifest> };
      return { ...manifest, escrow: { ...escrow, deployments: escrow.deployments.map((deployment) => ({ ...deployment, vault: "0x00000000000000000000000000000000000000fb" })) } };
    });
    await site.click(approve);
    await shown(text("This project's vault was replaced. No new deposit was sent. Check the new vault before you deposit.")).toMatchObject({ visible: true });
    await shown(review).toMatchObject({ count: 0 });
    expect(await walletPrompts()).toEqual([]);
  });

  // spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"
  it("a sent deposit can still be checked after the project was paused", async () => {
    const { id } = await sponsored("Parked", startingNextMonth);
    const reads = await holdReads(id);
    await reads("0");
    await openLink(id, "1");
    await sendDeposit();
    await paused(id);
    await openLink(id, "1");
    await shown(closedToSponsors).toMatchObject({ visible: true });
    await shown(text("Sent, no need to send it again")).toMatchObject({ visible: true });
    for (const absent of [field("Token amount"), named("button", "Review deposit"), text(noRefund), text("Deposit by ")]) await shown(absent).toMatchObject({ count: 0 });
    await fits();
    await site.finalize();
    await site.click(named("button", "Connect Anvil Wallet"));
    await site.click(named("button", "Check transaction"));
    await shown(thanks).toMatchObject({ visible: true });
    await shown(closedToSponsors).toMatchObject({ visible: true });
    for (const absent of [field("Token amount"), named("button", "Make another deposit")]) await shown(absent).toMatchObject({ count: 0 });
  });

  // spec/frontend/fundPool.md, "The owner sees every step, a sponsor only a deposit into an active project's vault"
  it("somebody signed in who is not the owner deposits, and an unread access check offers no form", async () => {
    await site.allow(refusedLoads, "^40[13] GET /api/v1/project-vaults/", "^503 GET /api/v1/project-vaults/", "^console Failed to load resource: the server responded with a status of 503");
    const { id } = await sponsored("Befriended", startingNextMonth);
    const reads = await holdReads(id);
    await reads("0");
    await signIn(helper.login, `${fundPath(id)}?months=1`);
    await site.fail("GET", vaultPath(id), 503, { error: "unavailable", message: "Unavailable." });
    await openLink(id, "1");
    await shown(named("button", "Retry")).toMatchObject({ visible: true });
    for (const absent of [anyDepositForm, named("button", "Connect", { exact: false }), steps]) await shown(absent).toMatchObject({ count: 0 });
    await site.unfail("GET", vaultPath(id));
    await site.click(named("button", "Retry"));
    await shown(text(`5 USDC for ${monthName(1)}`, true)).toMatchObject({ visible: true });
    await shown(steps).toMatchObject({ count: 0 });
    await sendDeposit();
    await site.finalize();
    await site.click(named("button", "Check transaction"));
    await shown(thanks).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
  it("the month changes while a sponsor's form is open", async () => {
    const { id } = await sponsored("Turning");
    const turn = cycleOf(1).getTime();
    await site.clock(new Date(turn - 60_000).toISOString());
    await openLink(id, "1");
    await shown(text(`5 USDC for ${monthName(0)}`, true)).toMatchObject({ visible: true });
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(named("button", "Review deposit")).toMatchObject({ visible: true, disabled: false });
    await site.clock(new Date(turn).toISOString());
    await site.click(named("button", "Review deposit"));
    await shown(text("A new month has started, so the amounts were updated.", true)).toMatchObject({ visible: true });
    await shown({ ...text(monthName(1)), within: main }).toMatchObject({ visible: true });
    await shown(review).toMatchObject({ count: 0 });
    expect(await walletPrompts()).toEqual([]);
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("a suggestion does not come back once a reading suggested nothing", async () => {
    const { id } = await sponsored("Forgotten", startingNextMonth);
    const reads = await holdReads(id);
    await reads("0");
    await openLink(id, "1");
    await site.click(named("button", "Connect Anvil Wallet"));
    await shown(field("Token amount")).toMatchObject({ value: "5" });
    await reads("5000000");
    await site.clock(new Date(Date.now() + 3_600_000).toISOString());
    await site.refocus();
    await shown(text(`${monthName(1)} is covered.`)).toMatchObject({ visible: true });
    await shown(field("Token amount")).toMatchObject({ value: "" });
    const totals = `/api/v1/payments/projects/${id}/vault`;
    const { body } = await site.fetch("GET", totals);
    await site.serve(totals, 200, JSON.parse(JSON.stringify(body).replaceAll('"freeBalance":"5000000"', '"freeBalance":"6000000"')));
    await site.clock(new Date(Date.now() + 7_200_000).toISOString());
    await site.refocus();
    await shown(text("You can review once it is.")).toMatchObject({ visible: true });
    await shown(field("Token amount")).toMatchObject({ value: "" });
  });

  // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
  it("the owner copies the link", async () => {
    const id = await createProject("Shared");
    await site.vault({ projectId: id });
    await pooled(id, startingNextMonth);
    await paused(id);
    await openFund(id);
    await shown(text("You can send a sponsor a link once the project is active.", true)).toMatchObject({ visible: true });
    await shown(named("button", "Copy link")).toMatchObject({ count: 0 });
    await activated(id);
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await openFund(id);
    await site.click(named("button", "Connect Anvil Wallet"));
    const { origin } = new URL(await site.where());
    for (const months of [1, 3]) {
      await site.click(field(months === 1 ? "1 month" : "3 months"));
      await site.click(named("button", "Copy link"));
      await shown(named("button", "Copied", { exact: false })).toMatchObject({ visible: true });
      await site.fill(field("Token amount"), "");
      await site.press("ControlOrMeta+V");
      await shown(field("Token amount")).toMatchObject({ value: `${origin}${fundPath(id)}?months=${months}` });
    }
    await shown(text("Copied", true)).toMatchObject({ count: 0 });
    await fits();
  });
});

// spec/backend/listing.md, "Story: Show only projects that pay"
describe("A project that is not on Slop", () => {
  const notHere = named("heading", "This project isn't on Slop.", { level: 1 });
  const ruleRuns = () => site.deploy({ ...roles, SLOP_ON_SLOP_RULE: "on" });
  const signedInAs = async (login: string, next: string) => {
    await site.deploy(roles);
    await signIn(login, "/how-it-works");
    await ruleRuns();
    expect((await site.open(next)).status).toBe(200);
  };
  const allowMissing = (id: string) => site.allow(refusedLoads, `^40[1349] GET /api/v1/(projects|project-setup|project-records|project-session)(/${id}.*)?$`);

  // spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"; spec/backend/listing.md, "The owner and a sponsor can still open a project that is not on Slop to fund it"
  it("the public sees no project, a sponsor still deposits and its owner still manages it", async () => {
    const { id } = await sponsored("Secluded", startingNextMonth);
    await ruleRuns();
    await allowMissing(id);
    expect((await site.open(`/projects/${id}`)).status).toBe(200);
    await shown(notHere).toMatchObject({ visible: true });
    await shown(named("link", "Fund it")).toMatchObject({ href: fundPath(id) });
    for (const absent of [text("Secluded"), text("USDC"), named("group", "Agent prompt")]) await shown(absent).toMatchObject({ count: 0 });
    await fits();

    await openLink(id, "1");
    await shown(named("heading", "Fund Secluded's pool", { level: 1 })).toMatchObject({ visible: true });
    await sendDeposit();

    expect((await site.open(`/projects/${id}/manage`)).status).toBe(200);
    await shown(named("link", "Sign in with GitHub", { within: main })).toMatchObject({ visible: true });
    await shown(text("Secluded")).toMatchObject({ count: 0 });
    await signedInAs(owner.login, `/projects/${id}/manage`);
    await shown(named("heading", "Settings", { level: 1 })).toMatchObject({ visible: true });
    await shown(text("this month's pool is")).toMatchObject({ visible: true });
    await openFund(id);
    await shown(text("this month's pool is")).toMatchObject({ visible: true });
  });

  // spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"
  it("without a vault only its owner opens the funding page", async () => {
    const id = await createProject("Vaultless");
    await activated(id);
    await signOut(owner.login);
    await ruleRuns();
    await allowMissing(id);
    expect((await site.open(fundPath(id))).status).toBe(200);
    await shown(notHere).toMatchObject({ visible: true });
    await shown(text("Vaultless")).toMatchObject({ count: 0 });
    await signedInAs(helper.login, `/projects/${id}/manage`);
    await shown(notHere).toMatchObject({ visible: true });
    await site.deploy(roles);
    await signOut(helper.login);
    await signedInAs(owner.login, fundPath(id));
    await shown(named("heading", "Fund Vaultless's pool", { level: 1 })).toMatchObject({ visible: true });
  });
});
