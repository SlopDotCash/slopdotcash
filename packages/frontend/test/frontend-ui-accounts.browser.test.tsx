import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { loginPath } from "../src/platform/environment.ts";
import { accessible, at, named, origin, shown, signIn, signOut, site, tabTo } from "./support/ui/browser.ts";

const users = {
  ada: { id: 1001, login: "octo-ada" },
  lin: { id: 1002, login: "octo-lin" },
  mae: { id: 1003, login: "octo-mae" },
  ivy: { id: 1004, login: "octo-ivy" },
  joe: { id: 1005, login: "octo-joe" },
  kai: { id: 1006, login: "octo-kai" },
  lea: { id: 1007, login: "octo-lea" },
  root: { id: 9001, login: "octo-root" },
} as const;

const signInLink = named("link", "Sign in with GitHub");
const evmCard = named("article", "EVM wallet");
const solanaCard = named("article", "Solana wallet");
const publicReuse = named("region", "Automatic payouts");
const allowBase = named("checkbox", "Allow public reuse on Base", { within: publicReuse });
const saveBase = named("button", "Save Base choice", { within: publicReuse });
const reuseWrites = async () => (await site.sent()).filter((sent) => sent.path === "/api/v1/payments/wallets/public-reuse");
const membersOf = (githubId: number) => site.sql("SELECT actor_id, public, closed_at FROM points_members WHERE github_id = ?", String(githubId));
const sessionsOf = (actorId: unknown) => site.sql("SELECT count(*) AS sessions FROM points_sessions WHERE actor_id = ?", String(actorId));

let expectedPopups = 0;

beforeEach(async () => {
  expectedPopups = 0;
  await site.start();
  // spec/frontend/referralSettings.md, "A member without a name gets their GitHub login as the name"
  await site.allow("^failed POST /api/v1/referrals/code net::ERR_ABORTED$");
  for (const user of Object.values(users)) await site.user(user.id, user.login);
});

afterEach(async () => {
  expect(await site.popups()).toBe(expectedPopups);
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

// spec/frontend/navigation.md, "Story: Resume an authorized destination after signing in"; spec/backend/accounts.md, "Story: Sign in with GitHub and keep one immutable account"
describe("Resume an authorized destination after signing in", () => {
  // spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"; spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"; spec/backend/accounts.md, "A web sign-in consumes one web assertion and opens a public membership"
  it("a signed-out private destination keeps its URL", async () => {
    expect((await site.open("/earnings")).status).toBe(200);
    await shown(signInLink).toMatchObject({ visible: true, href: loginPath("/earnings") });
    await shown(named("link", "Log in")).toMatchObject({ href: loginPath("/earnings") });
    await at("/earnings");
    expect((await site.sent()).filter((sent) => sent.path.startsWith("/api/v1/payments/"))).toEqual([]);

    await site.github(users.ada.login);
    await site.click(signInLink);
    await at(loginPath("/earnings"));
    await site.click(named("button", "Continue with GitHub"));
    await at("/earnings");
    await shown(named("heading", "Payouts", { level: 1 })).toMatchObject({ visible: true });
    await shown({ text: "No awards yet" }).toMatchObject({ visible: true });
    const [member] = await membersOf(users.ada.id);
    expect(member).toMatchObject({ closed_at: null });

    await signOut(users.ada.login);
    await signIn(users.ada.login, "/account#wallets");
    expect(await membersOf(users.ada.id)).toEqual([member]);
  });

  // spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
  it("a return destination off this origin is never followed", async () => {
    await site.allow("^404 GET /data/points-summary\\.json$", "^console Failed to load resource: the server responded with a status of 404");
    await site.github(users.ada.login);
    await site.open(`/login?next=${encodeURIComponent("https://example.org/account")}`);
    await site.click(named("button", "Continue with GitHub"));
    await expect.poll(async () => new URL(await site.where()).pathname, { timeout: 30_000 }).not.toBe("/login");
    expect(new URL(await site.where()).origin).toBe(origin);

    await signOut(users.ada.login);
    await site.github(users.ada.login);
    await site.open(`/login?next=${encodeURIComponent("/login/")}`);
    await site.click(named("button", "Continue with GitHub"));
    await at("/");
  });
});

// spec/backend/accounts.md, "Story: Close and reopen an account without losing history"
describe("Close and reopen an account without losing history", () => {
  // spec/backend/accounts.md, "Confirmed closure ends every session, hides the membership, disconnects X and withdraws both email consents"; spec/backend/accounts.md, "An ordinary sign-in cannot reopen a closed account; explicit reopening can"
  it("a closed account signs out everywhere and only an", async () => {
    await site.allow("^console Failed to load resource: the server responded with a status of 40[19]", "^409 POST /api/v1/points/join$", "^401 GET /api/v1/payments/me$");
    const emailAddress = named("textbox", "Email address");
    await signIn(users.lin.login, "/account");
    await shown(emailAddress).toMatchObject({ visible: true });
    await shown(named("form", "Close account")).toMatchObject({ count: 0 });
    const [before] = await membersOf(users.lin.id);
    expect(before).toMatchObject({ public: 1, closed_at: null });

    const closed = await site.fetch("POST", "/api/v1/points/account/close", { login: users.lin.login });
    expect(closed).toMatchObject({ status: 200, body: { closed: true } });
    expect(await membersOf(users.lin.id)).toEqual([{ actor_id: before?.actor_id, public: 0, closed_at: expect.any(String) as unknown }]);
    expect(await sessionsOf(before?.actor_id)).toEqual([{ sessions: 0 }]);
    expect(await site.fetch("GET", "/api/v1/payments/me")).toMatchObject({ status: 401 });

    await site.refocus();
    await shown(named("link", "Log in")).toMatchObject({ visible: true });
    await shown(signInLink).toMatchObject({ visible: true });

    await site.github(users.lin.login);
    await site.open(loginPath("/account"));
    await site.click(named("button", "Continue with GitHub"));
    await shown(named("button", "Reopen account")).toMatchObject({ visible: true, disabled: false });
    await shown(named("button", "Continue with GitHub")).toMatchObject({ count: 0 });
    expect(await membersOf(users.lin.id)).toEqual([{ actor_id: before?.actor_id, public: 0, closed_at: expect.any(String) as unknown }]);

    await site.click(named("button", "Reopen account"));
    await at("/account");
    await shown(named("heading", "Settings", { level: 1 })).toMatchObject({ visible: true });
    await shown(emailAddress).toMatchObject({ visible: true });
    expect(await membersOf(users.lin.id)).toEqual([{ actor_id: before?.actor_id, public: 1, closed_at: null }]);
  });
});

// spec/backend/accounts.md, "Story: Keep mail consent tied to the signed-in account"; spec/frontend/presentation.md, "Story: Find account controls on their existing separate pages"
describe("Keep mail consent tied to the signed-in account", () => {
  // spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"; spec/backend/email.md, "Verification is account-bound, single-use, unexpired and applies the consent requested with it"; spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"
  it("a same-account focus check keeps the draft editable", async () => {
    const email = "octo-mae@example.test";
    const field = named("textbox", "Email address");
    const verify = named("button", "Verify");
    await signIn(users.mae.login, "/account#notifications");
    await shown(named("region", "Wallets")).toMatchObject({ visible: true });
    await shown(named("region", "Email preferences")).toMatchObject({ visible: true });
    await site.fill(field, email);
    await site.click(named("checkbox", "Activity"));

    await site.hold("GET", "/api/v1/project-session");
    await site.refocus();
    await shown(verify).toMatchObject({ disabled: true });
    await shown(field).toMatchObject({ disabled: false, value: email });
    await site.release("GET", "/api/v1/project-session");
    await shown(verify).toMatchObject({ disabled: false });
    await shown(field).toMatchObject({ value: email });

    await site.click(verify);
    await expect.poll(async () => (await site.verifications()).filter((sent) => sent.githubId === String(users.mae.id)).length, { timeout: 30_000 }).toBe(1);
    await shown(named("region", "Email preferences")).toMatchObject({ text: expect.stringContaining(email) as unknown });
    const [sent] = (await site.verifications()).filter((each) => each.githubId === String(users.mae.id));

    await site.open(`/inbox#verify-email=${sent?.token ?? ""}`);
    await site.click(named("button", "Verify email"));
    await shown({ text: "Verified", exact: true }).toMatchObject({ visible: true });
    await site.open("/account#notifications");
    await shown(named("switch", "Activity")).toMatchObject({ checked: true, disabled: false });
    await expect.poll(() => site.sql("SELECT enabled FROM notification_email_preferences WHERE github_id = ?", String(users.mae.id))).toEqual([{ enabled: 1 }]);

    await site.click(named("switch", "Activity"));
    await shown(named("switch", "Activity")).toMatchObject({ checked: false });
    await expect.poll(() => site.sql("SELECT enabled FROM notification_email_preferences WHERE github_id = ?", String(users.mae.id))).toEqual([{ enabled: 0 }]);

    await site.open("/inbox#verify-email=zz");
    await shown({ text: "This email link is invalid.", exact: true }).toMatchObject({ visible: true });
  });
});

// spec/frontend/composition.md, "Story: Change accounts without disclosing the prior account's draft"
describe("Change accounts without disclosing the prior", () => {
  // spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/backend/accounts.md, "Sign-out ends only the caller's session and revocation never reaches another account"
  it("after another account signs in elsewhere, the", async () => {
    const draft = "octo-ivy-private@example.test";
    await site.allow("^console Failed to load resource: the server responded with a status of 40[13]", "^40[13] (GET|POST) /api/v1/");
    await signIn(users.ivy.login, "/account#notifications");
    await site.fill(named("textbox", "Email address"), draft);

    await site.open("/account", "other");
    await signOut(users.ivy.login);
    await signIn(users.joe.login, "/account", "other");

    await site.tab("main");
    const mark = (await site.sent()).length;
    await site.refocus();
    await shown(named("button", users.joe.login, { exact: false })).toMatchObject({ visible: true });
    await expect.poll(() => site.leaks(draft), { timeout: 30_000 }).toBe(false);
    expect(await site.leaks(users.ivy.login)).toBe(false);
    expect((await site.sent()).slice(mark).filter((sent) => sent.actor === String(users.ivy.id))).toEqual([]);
  });
});

// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
describe("An identity refresh applies only within the", () => {
  // spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"
  it("an admin view closes when a tab return finds no", async () => {
    await site.allow("^console Failed to load resource: the server responded with a status of 40[13]", "^40[13] (GET|POST) /api/v1/", "^console Failed to load resource: the server responded with a status of 422", "^422 POST /api/v1/referrals/code$");
    const admin = named("navigation", "Administration");
    await signIn(users.root.login, "/admin");
    await shown(admin).toMatchObject({ visible: true });

    await site.open("/account", "other");
    await signOut(users.root.login);
    await site.tab("main");
    await site.refocus();
    await shown(signInLink).toMatchObject({ visible: true });
    await shown(admin).toMatchObject({ count: 0 });
    await at("/admin");

    await signIn(users.root.login, "/admin");
    await shown(admin).toMatchObject({ visible: true });
    await site.hold("GET", "/api/v1/project-session");
    await site.refocus();
    await signOut(users.root.login);
    await site.release("GET", "/api/v1/project-session");
    await shown(signInLink).toMatchObject({ visible: true });
    await shown(admin).toMatchObject({ count: 0 });
    await shown(named("link", "Log in")).toMatchObject({ visible: true });
  });
});

// spec/backend/wallets.md, "Story: Replace a payout wallet without losing the current destination"; spec/frontend/wallets.md, "Story: Choose a wallet without a lookalike taking its place"
describe("Replace a payout wallet without losing the current", () => {
  // spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"; spec/frontend/wallets.md, "A prompt uses the selected provider object and refuses after an account or chain change"; spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row"; spec/settlement/payment.md, "A destination requires the current account and wallet consent"; spec/backend/bindingConsent.md, "EVM consent names one registered deployment, the authorized claim and an expected version"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
  it("the picker cancels without a wallet request, a", async () => {
    await site.wallets({ evm: { name: "Anvil Wallet" }, solana: { name: "Ed25519 Wallet" } });
    await signIn(users.kai.login, "/account#wallets");
    const connect = named("button", "Connect EVM wallet");
    const picker = named("dialog", "Connect an EVM wallet");

    await site.click(connect);
    await shown(named("button", "Connect Anvil Wallet", { within: picker })).toMatchObject({ visible: true });
    await shown(picker).toMatchObject({ text: expect.stringContaining("Your payout message and signature may become public on-chain.") as unknown });
    await site.press("Escape");
    await shown(picker).toMatchObject({ count: 0 });
    await expect.poll(() => site.focused()).toMatchObject({ name: "Connect EVM wallet" });
    expect(await site.walletAsked()).toEqual([]);

    await site.walletReject();
    await site.click(connect);
    await site.click(named("button", "Connect Anvil Wallet", { within: picker }));
    await shown(named("alert")).toMatchObject({ visible: true });
    await shown(named("img", "Confirmed", { within: evmCard })).toMatchObject({ count: 0 });

    await site.click(connect);
    await site.click(named("button", "Connect Anvil Wallet", { within: picker }));
    const first = (await site.walletAddresses()).evm ?? "";
    await shown(named("img", "Confirmed", { within: evmCard })).toMatchObject({ visible: true });
    await site.open("/account#wallets");
    await shown(evmCard).toMatchObject({ text: expect.stringContaining(first) as unknown });

    await shown(allowBase).toMatchObject({ checked: false });
    await shown(saveBase).toMatchObject({ disabled: true });
    await site.click(allowBase);
    expect(await reuseWrites()).toEqual([]);
    await site.click(saveBase);
    await shown({ text: "Saved · On", exact: true, within: publicReuse }).toMatchObject({ count: 1, visible: true });
    await site.open("/account#wallets");
    await shown(allowBase).toMatchObject({ checked: true });
    await shown(named("checkbox", "Allow public reuse on Ethereum")).toMatchObject({ checked: false });
    const change = named("button", "Change EVM wallet");
    const question = named("heading", "Change EVM address?");
    await site.walletAccount(1);
    const second = (await site.walletAddresses()).evm ?? "";
    await site.click(change);
    await site.click(named("button", "Connect Anvil Wallet", { within: named("dialog", "Connect an EVM wallet") }));
    await shown(question).toMatchObject({ focused: true });
    await shown(evmCard).toMatchObject({ text: expect.stringContaining("Your payout message and signature may become public on-chain.") as unknown });
    const signed = (await site.walletAsked()).filter((asked) => asked.method === "personal_sign").length;
    await site.click(named("button", "Keep saved"));
    await shown(question).toMatchObject({ count: 0 });
    await expect.poll(() => site.focused()).toMatchObject({ name: "Change EVM wallet" });
    expect((await site.walletAsked()).filter((asked) => asked.method === "personal_sign").length).toBe(signed);
    await site.open("/account#wallets");
    await shown(evmCard).toMatchObject({ text: expect.stringContaining(first) as unknown });

    await site.click(change);
    await site.click(named("button", "Connect Anvil Wallet", { within: named("dialog", "Connect an EVM wallet") }));
    await site.click(named("button", "Register"));
    await shown(evmCard).toMatchObject({ text: expect.stringContaining(second) as unknown });
    await shown(named("img", "Confirmed", { within: evmCard })).toMatchObject({ visible: true });
    await site.open("/account#wallets");
    await shown(evmCard).toMatchObject({ text: expect.stringContaining(second) as unknown });
    expect((await site.read(evmCard)).text).not.toContain(first);
    await shown(allowBase).toMatchObject({ checked: false });
    expect(await reuseWrites()).toHaveLength(1);

    await site.click(named("button", "Connect Solana wallet"));
    await site.click(named("button", "Connect Ed25519 Wallet", { within: named("dialog", "Connect a Solana wallet") }));
    await shown(named("img", "Confirmed", { within: solanaCard })).toMatchObject({ visible: true });
    await site.open("/account#wallets");
    await shown(solanaCard).toMatchObject({ text: expect.stringContaining((await site.walletAddresses()).solana ?? "") as unknown });

    const vault = `0x${"2".repeat(40)}`;
    const obligation = "obligation-consent";
    await site.sql(
      "INSERT INTO payment_obligations(id,project_id,github_user_id,network,chain,vault,asset_address,asset_decimals,gross_base,fee_base,source_digest,state,created_at) VALUES(?,'consent-kit',?,'base-mainnet','base',?,'0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',6,'1000000','20000',?,'reserved',?)",
      obligation,
      String(users.kai.id),
      vault,
      "a".repeat(64),
      new Date().toISOString(),
    );
    const signatures = async () => (await site.walletAsked()).filter((asked) => asked.method === "personal_sign" || asked.method === "eth_signTypedData_v4").length;
    const signedBefore = await signatures();
    await site.open("/earnings");
    await shown(named("heading", "Payouts", { level: 1 })).toMatchObject({ visible: true });
    const authorize = named("button", "Authorize payout wallet");
    const review = named("dialog", "Authorize payout wallet");
    await site.click(authorize);
    await shown(named("group", "Vault", { within: review })).toMatchObject({ visible: true, text: vault });
    expect((await site.read(named("group", "Your wallet", { within: review }))).text.toLowerCase()).toBe(second.toLowerCase());
    await shown(named("img", "Base", { within: review })).toMatchObject({ visible: true });
    await shown(named("button", "Sign with Anvil Wallet", { within: review })).toMatchObject({ visible: true, disabled: false });
    await shown({ text: "Paid", exact: true }).toMatchObject({ count: 0 });
    expect(await signatures()).toBe(signedBefore);
    await site.press("Escape");
    await shown(review).toMatchObject({ count: 0 });
    await expect.poll(() => site.focused()).toMatchObject({ name: "Authorize payout wallet" });
    expect(await signatures()).toBe(signedBefore);
    expect(await site.sql("SELECT state FROM payment_obligations WHERE id = ?", obligation)).toEqual([{ state: "reserved" }]);
  });
});

// spec/backend/walletSignIn.md, "Story: Sign in with an authorized payout wallet when GitHub cannot vouch"; spec/backend/walletSignIn.md, "Story: Turn wallet sign-in off when a wallet is lost"
describe("Sign in with a payout wallet", () => {
  // spec/backend/walletSignIn.md, "A signed challenge opens a wallet session only for the one open, non-team account that authorized that wallet and allows wallet sign-in"; spec/backend/walletSignIn.md, "A wallet session reaches only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out and the wallet sign-in switch"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
  it("an authorized wallet signs in and can be turned off", async () => {
    await site.allow("^console Failed to load resource: the server responded with a status of 403 \\(Forbidden\\)$", "^403 POST /api/v1/points/wallet-sign-in$");
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await signIn(users.lea.login, "/account#wallets");
    await site.click(named("button", "Connect EVM wallet"));
    await site.click(named("button", "Connect Anvil Wallet", { within: named("dialog", "Connect an EVM wallet") }));
    await shown(named("img", "Confirmed", { within: evmCard })).toMatchObject({ visible: true });
    await signOut(users.lea.login);

    const walletSignIn = named("button", "Sign in with Anvil Wallet");
    await site.open(loginPath("/earnings"));
    await site.click(walletSignIn);
    await at("/earnings");
    await shown(named("heading", "Payouts", { level: 1 })).toMatchObject({ visible: true });
    await shown(named("button", users.lea.login, { exact: false })).toMatchObject({ visible: true });
    await shown(publicReuse).toMatchObject({ text: expect.stringContaining("Sign in with GitHub to change these settings.") as unknown });
    await shown(allowBase).toMatchObject({ count: 0 });
    await shown(saveBase).toMatchObject({ count: 0 });

    await site.open("/account");
    await shown(named("heading", "Wallet sign-in")).toMatchObject({ visible: true });
    await shown(named("heading", "Wallets")).toMatchObject({ count: 0 });
    await shown(named("heading", "Email preferences")).toMatchObject({ count: 0 });
    await site.click(named("button", "Turn off"));
    await shown(named("link", "Log in")).toMatchObject({ visible: true });
    const [member] = await membersOf(users.lea.id);
    expect(await site.sql("SELECT turned_off_by FROM wallet_sign_in_off WHERE actor_id = ?", String(member?.actor_id))).toEqual([{ turned_off_by: "member" }]);

    await site.open(loginPath("/earnings"));
    await site.click(walletSignIn);
    await shown({ text: "This wallet cannot sign you in", exact: false }).toMatchObject({ visible: true });
    await at(loginPath("/earnings"));
  });
});

// spec/backend/bindingConsent.md, "Story: Consent to bind the authorized payout wallet to a project vault"; spec/settlement/bindingAuthority.md, "Payouts reopens with the current wallet authorization or finalized binding"; spec/frontend/walletConsent.md, "Story: Claim a reserved award from one link"
describe("Payout authorization", () => {
  // spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"; spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
  it("restores on reload", { timeout: 150_000 }, async () => {
    await site.allow(
      "^console Applying inline style violates the following Content Security Policy directive 'style-src 'self''",
      "^failed GET /api/v1/project-session net::ERR_ABORTED$",
      "^failed GET /contributor-allocation\\.json net::ERR_ABORTED$",
    );
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await site.backendRpc();

    const project = "payout-consent";
    const actor = String(users.kai.id);
    const now = new Date().toISOString();
    const manifest = JSON.stringify({ id: project, status: "active" });
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(manifest))), (byte) => byte.toString(16).padStart(2, "0")).join("");
    await site.sql("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,actor_github_id,actor_github_login,created_at) VALUES(?,1,?,?,?,?,?,?)", project, manifest, digest, "Register browser test project", actor, users.kai.login, now);
    await site.sql("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'active',1,?,?,?,?)", project, manifest, digest, now, now);
    const { vault, asset } = await site.vault({ projectId: project });
    await site.finalize();
    await site.sql("INSERT INTO payment_obligations(id,project_id,github_user_id,network,chain,vault,asset_address,asset_decimals,gross_base,fee_base,source_digest,state,created_at) VALUES('payout-consent-award',?,?,'base-mainnet','base',?,?,6,'1000000','20000',?,'reserved',?)", project, actor, vault, asset, "b".repeat(64), now);
    await site.sql("INSERT INTO monthly_reward_bases(project_id,period,manifest,manifest_sha256,source_snapshot_sha256,cap_base,recipient_count,created_at) VALUES(?,'2026-10','{}',?,?,'1000000',1,?)", project, "c".repeat(64), "d".repeat(64), now);
    await site.sql("INSERT INTO monthly_payment_runs(project_id,period,trigger,actor_id,allocation_sequence,snapshot,snapshot_sha256,network,vault,total_gross_base,frozen_at,obligations_created_at) VALUES(?,'2026-10','automatic',NULL,0,'{}',?,'base-mainnet',?,'1000000',?,?)", project, "c".repeat(64), vault, now, now);
    await site.sql("INSERT INTO monthly_payment_obligations(project_id,period,github_user_id,github_login,gross_base,fee_base,source_digest,network,vault,created_at) VALUES(?,'2026-10',?,?,'1000000','20000',?,'base-mainnet',?,?)", project, actor, users.kai.login, "b".repeat(64), vault, now);

    await signIn(users.kai.login, "/earnings");
    await shown(named("region", "Awards and payments")).toMatchObject({ visible: true, text: expect.stringContaining("October 2026") as unknown });
    const claim = named("button", "Claim award");
    const authorize = named("button", "Authorize payout wallet");
    const pending = { text: "Authorized · pending", exact: true };
    const finalized = { text: "Wallet bound", exact: true };
    await shown(authorize).toMatchObject({ count: 0 });
    const signs = () => site.walletAsked().then((asks) => asks.filter((ask) => ask.method === "eth_signTypedData_v4").length);
    const possessions = () => site.walletAsked().then((asks) => asks.filter((ask) => ask.method === "personal_sign").length);
    const savedAddresses = async () => {
      const read = await site.fetch("GET", "/api/v1/payments/me");
      const listed = typeof read.body === "object" && read.body !== null && "wallets" in read.body && Array.isArray(read.body.wallets) ? read.body.wallets : [];
      return listed.map((wallet: unknown) => (typeof wallet === "object" && wallet !== null && "address" in wallet ? wallet.address : undefined));
    };
    const claimDialog = named("dialog", "Claim award");
    const claimProblem = named("alert", undefined, { within: claimDialog });
    const signClaim = named("button", "Sign with Anvil Wallet", { within: claimDialog });
    const claimer = (await site.walletAddresses()).evm ?? "";
    await site.click(claim);
    await shown(claimDialog).toMatchObject({ text: expect.stringContaining("This vault also needs a separate signature. Your payout message and signature may become public on-chain.") as unknown });
    expect(await possessions()).toBe(0);
    await site.walletFail("eth_signTypedData_v4");
    await site.click(signClaim);
    await shown(claimProblem).toMatchObject({ visible: true });
    const registered = await possessions();
    expect(registered).toBeGreaterThan(0);
    expect(new Set(await savedAddresses())).toEqual(new Set([claimer]));

    await site.walletAccount(1);
    await site.click(signClaim);
    await shown(claimProblem).toMatchObject({ visible: true, text: expect.stringContaining(`Wrong address. Connect ${claimer.slice(0, 6)}…${claimer.slice(-4)}.`) as unknown });
    expect(await possessions()).toBe(registered);
    expect(new Set(await savedAddresses())).toEqual(new Set([claimer]));

    await site.walletAccount(0);
    await site.hold("POST", "/api/v1/payments/wallets/bind-authorize");
    await site.click(signClaim);
    await expect.poll(signs, { timeout: 30_000 }).toBe(2);
    await site.allow("^console Failed to load resource: the server responded with a status of 503", "^503 GET /api/v1/payments/me$");
    await site.fail("GET", "/api/v1/payments/me", 503, { error: "payments_unavailable" });
    await site.release("POST", "/api/v1/payments/wallets/bind-authorize");
    await shown(named("button", "Retry")).toMatchObject({ visible: true });
    expect(await possessions()).toBe(registered);
    await shown(claim).toMatchObject({ count: 0 });
    await shown(authorize).toMatchObject({ count: 0 });
    await site.unfail("GET", "/api/v1/payments/me");
    await site.click(named("button", "Retry"));
    await shown(pending).toMatchObject({ visible: true });
    expect(await signs()).toBe(2);

    await site.open("/earnings");
    await shown(pending).toMatchObject({ visible: true });
    await shown(authorize).toMatchObject({ count: 0 });
    expect(await signs()).toBe(2);
    expect(await site.fetch("GET", "/api/v1/payments/me")).toMatchObject({ status: 200, body: { payments: [{ bindingStatus: "pending", contributionMonth: "2026-10", state: "reserved" }] } });

    await site.backendRpc(false);
    await site.open("/earnings");
    await shown({ text: "Authorization unavailable", exact: true }).toMatchObject({ visible: true });
    await shown(authorize).toMatchObject({ count: 0 });
    await site.backendRpc();
    await site.click(named("button", "Retry wallet authorization"));
    await shown(pending).toMatchObject({ visible: true });

    await site.bindPayout(actor, vault);
    await site.open("/earnings");
    await shown(pending).toMatchObject({ visible: true });
    await shown(finalized).toMatchObject({ count: 0 });
    await site.finalize();
    await site.open("/earnings");
    await shown(finalized).toMatchObject({ visible: true });
    await shown(authorize).toMatchObject({ count: 0 });
    await shown({ text: "Paid", exact: true }).toMatchObject({ count: 0 });
    expect(await signs()).toBe(2);
    expect(await site.sql("SELECT state, paid_transaction FROM payment_obligations WHERE id = 'payout-consent-award'")).toEqual([{ state: "reserved", paid_transaction: null }]);
    await accessible();

    await site.open("/account#wallets");
    await site.walletAccount(2);
    const replacement = (await site.walletAddresses()).evm ?? "";
    expect(replacement).toMatch(/^0x[0-9a-f]{40}$/iu);
    await site.click(named("button", "Change EVM wallet"));
    await site.click(named("button", "Connect Anvil Wallet", { within: named("dialog", "Connect an EVM wallet") }));
    await site.click(named("button", "Register"));
    await expect.poll(async () => (await site.read(evmCard)).text, { timeout: 30_000 }).toContain(replacement);
    await shown(named("img", "Confirmed", { within: evmCard })).toMatchObject({ visible: true });
    await site.open("/earnings");
    await shown(authorize).toMatchObject({ visible: true });
    const payments = await site.fetch("GET", "/api/v1/payments/me");
    expect(payments.status).toBe(200);
    const wallets = typeof payments.body === "object" && payments.body !== null && "wallets" in payments.body && Array.isArray(payments.body.wallets) ? payments.body.wallets : [];
    expect(wallets.some((wallet: unknown) => typeof wallet === "object" && wallet !== null && "chain" in wallet && "address" in wallet && "authorized" in wallet && wallet.chain === "base" && wallet.address === replacement.toLowerCase() && wallet.authorized === true)).toBe(true);
    await shown(finalized).toMatchObject({ count: 0 });
    expect(await signs()).toBe(2);

    await site.sql(
      "INSERT INTO payment_obligations(id,project_id,github_user_id,network,chain,vault,asset_address,asset_decimals,gross_base,fee_base,source_digest,state,created_at,paid_transaction) VALUES('unlinked-paid','unlinked-kit',?,'base-mainnet','base',?,'0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',6,'1000000','20000',?,'paid',?,'0x1111111111111111111111111111111111111111111111111111111111111111')",
      actor,
      `0x${"3".repeat(40)}`,
      "e".repeat(64),
      now,
    );
    await site.open("/earnings");
    await shown(named("region", "Awards and payments")).toMatchObject({ visible: true, text: expect.stringContaining("unlinked-kit") as unknown });
    const awardsText = (await site.read(named("region", "Awards and payments"))).text;
    expect(awardsText).toContain("October 2026");
    expect(awardsText).not.toContain("unlinked-kit ·");
    const combined = await site.fetch("GET", "/api/v1/payments/me");
    expect(combined.status).toBe(200);
    const combinedPayments = typeof combined.body === "object" && combined.body !== null && "payments" in combined.body && Array.isArray(combined.body.payments) ? combined.body.payments : [];
    expect(combinedPayments).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "payout-consent-award", contributionMonth: "2026-10", state: "reserved" }),
      expect.objectContaining({ id: "unlinked-paid", contributionMonth: null, state: "paid" }),
    ]));

    const addAutomaticAward = async (nextProject: string, source: string) => {
      const nextManifest = JSON.stringify({ id: nextProject, status: "active" });
      const nextDigest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nextManifest))), (byte) => byte.toString(16).padStart(2, "0")).join("");
      await site.sql("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,actor_github_id,actor_github_login,created_at) VALUES(?,1,?,?,?,?,?,?)", nextProject, nextManifest, nextDigest, "Register second project", actor, users.kai.login, now);
      await site.sql("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'active',1,?,?,?,?)", nextProject, nextManifest, nextDigest, now, now);
      const automatic = await site.vault({ projectId: nextProject, walletAuthorization: "automatic-v1" });
      await site.finalize();
      await site.sql("INSERT INTO payment_obligations(id,project_id,github_user_id,network,chain,vault,asset_address,asset_decimals,gross_base,fee_base,source_digest,state,created_at) VALUES(?,?,?,'base-mainnet','base',?,?,6,'1000000','20000',?,'reserved',?)", `award-${nextProject}`, nextProject, actor, automatic.vault, automatic.asset, source.repeat(64), now);
    };
    await addAutomaticAward("automatic-payouts", "a");
    await site.open("/earnings");
    await shown({ text: "Consent needed", exact: true }).toMatchObject({ visible: true, count: 1 });
    await shown({ text: "Wallet authorized", exact: true }).toMatchObject({ count: 0 });
    await shown(publicReuse).toMatchObject({ text: expect.stringContaining("across all participating projects") as unknown });
    const disclosure = (await site.read(publicReuse)).text;
    expect(disclosure).toContain("Your wallet address, signature and signed message");
    expect(disclosure).toContain("challenge and expiry");
    expect(disclosure).toContain("public on-chain");
    expect(disclosure).toContain("stays public permanently");
    await shown(allowBase).toMatchObject({ count: 1, checked: false });
    await shown(saveBase).toMatchObject({ disabled: true });
    const beforeReuse = await possessions();
    await site.click(allowBase);
    expect(await reuseWrites()).toEqual([]);
    await site.click(saveBase);
    await shown({ text: "Wallet authorized", exact: true }).toMatchObject({ visible: true, count: 1 });
    await shown({ text: "Needs wallet", exact: true }).toMatchObject({ count: 0 });
    await shown(named("link", "Wallet authorized")).toMatchObject({ count: 0 });
    await shown(authorize).toMatchObject({ count: 1 });
    await addAutomaticAward("automatic-reuse", "f");
    await site.open("/earnings");
    await shown({ text: "Wallet authorized", exact: true }).toMatchObject({ count: 2 });
    await shown(allowBase).toMatchObject({ count: 1, checked: true });
    await shown(saveBase).toMatchObject({ disabled: true });
    expect(await reuseWrites()).toEqual([{ method: "POST", path: "/api/v1/payments/wallets/public-reuse", actor }]);
    await site.click(allowBase);
    await site.click(saveBase);
    await shown({ text: "Consent needed", exact: true }).toMatchObject({ count: 2 });
    await shown({ text: "Wallet authorized", exact: true }).toMatchObject({ count: 0 });
    expect(await possessions()).toBe(beforeReuse);
    expect(await reuseWrites()).toHaveLength(2);
    await shown(claim).toMatchObject({ count: 0 });
    expect(await signs()).toBe(2);
    await accessible();
  });
});

// spec/backend/identity.md, "Story: Start and complete a GitHub sign-in flow"
describe("Start and complete a GitHub sign-in flow", () => {
  // spec/backend/identity.md, "A website flow belongs to the browser that started it"
  it("a browser that keeps no sign-in cookie is told to", async () => {
    expectedPopups = 1;
    await site.allow("^console Failed to load resource: the server responded with a status of 403", "^403 POST /v1/oauth/poll$");
    await site.github(users.kai.login);
    await site.blockCookies();
    await site.open(loginPath("/account"));
    await shown(named("heading", "Log in", { level: 1 })).toMatchObject({ visible: true });
    await site.click(named("button", "Continue with GitHub"));
    await shown({ text: "Sign-in could not be confirmed in this browser. Allow cookies for slop.cash, then start again." }).toMatchObject({ visible: true });
    await shown(named("button", users.kai.login, { exact: false })).toMatchObject({ count: 0 });
    expect(await membersOf(users.kai.id)).toEqual([]);
  });
});

// spec/frontend/projections.md, "Interface capability requirements survive responsive and accessibility modes"
describe("Interface capability requirements survive responsive", () => {
  // spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"
  it("at 320 px, with reduced motion and 200% text, every", async () => {
    await site.wallets({ evm: { name: "Anvil Wallet" } });
    await site.open("/account");
    await site.view(320, 640, true);
    await shown(signInLink).toMatchObject({ visible: true });
    await accessible();

    await signIn(users.lea.login, "/account");
    await shown(named("region", "Email preferences")).toMatchObject({ visible: true });
    await shown(named("button", "Link Tangled account")).toMatchObject({ visible: true });
    await accessible();
    await site.enlarge(named("main"));
    await accessible();

    await tabTo("Connect EVM wallet");
    await site.press("Enter");
    await shown(named("dialog", "Connect an EVM wallet")).toMatchObject({ visible: true });
    await tabTo("Connect Anvil Wallet");
    await site.press("Enter");
    await shown(named("img", "Confirmed", { within: evmCard })).toMatchObject({ visible: true });
    await accessible();
    await site.restore();

    const [lea] = await membersOf(users.lea.id);
    await site.sql(
      "INSERT INTO tangled_links (github_id, github_node_id, github_login, did, handle, linked_at) VALUES (?, ?, ?, ?, ?, ?)",
      String(users.lea.id), String(lea?.actor_id), users.lea.login, "did:plc:leatangled", "a-long-tangled-handle-for-reflow.tngl.sh", "2026-12-02T12:00:00.000Z",
    );
    await site.open("/account?tangled=linked#tangled");
    await shown(named("button", "Unlink")).toMatchObject({ visible: true });
    await site.enlarge(named("main"));
    await accessible();
    await site.restore();

    await site.open("/earnings");
    await shown(named("heading", "Payouts", { level: 1 })).toMatchObject({ visible: true });
    await site.enlarge(named("main"));
    await accessible();
    await site.restore();

    const heldAt = new Date().toISOString();
    await site.sql("INSERT INTO notifications(event_key,recipient_github_id,kind,subject,action_path,source_at,created_at) VALUES(?,?,'payout_held','vault-kit','/earnings',?,?)", `payout-held:reflow:${heldAt}`, String(users.lea.id), heldAt, heldAt);
    await site.open("/inbox");
    await shown(named("radio", "Reviews")).toMatchObject({ visible: true });
    await accessible();
    await site.enlarge(named("main"));
    await accessible();
    await shown(named("radio", "Reviews")).toMatchObject({ visible: true });
    await site.restore();
  });
});

// spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"
describe("Link a Tangled account to a member", () => {
  const tangled = named("region", "Tangled account");
  const linkButton = named("button", "Link Tangled account", { within: tangled });
  const linksOf = (githubId: number) => site.sql("SELECT did, handle FROM tangled_links WHERE github_id = ?", String(githubId));

  // spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it"
  it("a signed-in member is offered the Tangled link", async () => {
    await site.allow("^console Failed to load resource: the server responded with a status of 404", "^404 POST /api/v1/tangled-link/start$");
    await site.open("/account");
    await shown(signInLink).toMatchObject({ visible: true });
    await shown(tangled).toMatchObject({ count: 0 });

    await signIn(users.ivy.login, "/account");
    await shown(named("heading", "Tangled account", { level: 2 })).toMatchObject({ visible: true });
    await shown({ text: "Merged pull requests on the Tangled copies of Charter and Slop count toward that project's pool once approved. Other projects are not included yet. Linked accounts are listed publicly." }).toMatchObject({ visible: true });
    await shown(linkButton).toMatchObject({ visible: true, disabled: false });

    await site.click(linkButton);
    await shown({ text: "Enter your Tangled handle first, such as alice.tngl.sh." }).toMatchObject({ visible: true });
    await site.fill(named("textbox", "Your Tangled handle", { within: tangled }), "ivy.tngl.sh");
    await site.click(linkButton);
    await shown({ text: "Linking could not start. Try again." }).toMatchObject({ visible: true });
    await at("/account");
    expect(await linksOf(users.ivy.id)).toEqual([]);
  });

  // spec/backend/tangledLink.md, "Unlinking stops credit for later merges only"; spec/backend/tangledLink.md, "An account identifier links to at most one member and a member to at most one account"
  it("a linked Tangled return shows the handle and unlinks", async () => {
    await signIn(users.joe.login, "/account");
    const [member] = await membersOf(users.joe.id);
    await site.sql(
      "INSERT INTO tangled_links (github_id, github_node_id, github_login, did, handle, linked_at) VALUES (?, ?, ?, ?, ?, ?)",
      String(users.joe.id), String(member?.actor_id), users.joe.login, "did:plc:joetangled", "joe.tngl.sh", "2026-12-02T12:00:00.000Z",
    );
    await site.open("/account?tangled=linked#tangled");
    await shown({ text: "@joe.tngl.sh", within: tangled }).toMatchObject({ visible: true });
    await shown(linkButton).toMatchObject({ count: 0 });

    await site.click(named("button", "Unlink", { within: tangled }));
    await shown(linkButton).toMatchObject({ visible: true });
    await at("/account#tangled");
    await shown({ text: "@joe.tngl.sh", within: tangled }).toMatchObject({ count: 0 });
    expect(await linksOf(users.joe.id)).toEqual([]);
  });

  // spec/backend/tangledLink.md, "An account identifier links to at most one member and a member to at most one account"
  it("a taken Tangled return names the other member", async () => {
    await signIn(users.kai.login, "/account");
    await site.open("/account?tangled=taken#tangled");
    const taken = { text: "That Tangled account is already linked to another Slop account." };
    await shown(taken).toMatchObject({ visible: true });
    await site.click(linkButton);
    await shown({ text: "Enter your Tangled handle first, such as alice.tngl.sh." }).toMatchObject({ visible: true });
    await shown(taken).toMatchObject({ count: 0 });
    await at("/account#tangled");

    await site.open("/account?tangled=cancelled#tangled");
    await shown({ text: "Linking was cancelled." }).toMatchObject({ visible: true });
    await site.open("/account?tangled=failed#tangled");
    await shown({ text: "Linking failed. Try again." }).toMatchObject({ visible: true });
    expect(await linksOf(users.kai.id)).toEqual([]);
  });
});

// spec/contributor/agentKey.md, "Story: Connect an agent with a personal read key"
describe("Connect an agent with a personal read key", () => {
  const access = named("region", "Agent access");
  const keysOf = (githubId: number) => site.sql("SELECT revoked_at IS NULL AS in_use FROM agent_keys WHERE github_id = ? ORDER BY created_at, rowid", String(githubId));

  // spec/contributor/agentKey.md, "An account holds at most one agent key in use, and creating one revokes the previous"
  it("a member creates, rotates and revokes the key and sees whether one is in use after a reload", async () => {
    await signIn(users.mae.login, "/account#agent-access");
    await shown({ text: "No agent key is in use.", within: access }).toMatchObject({ visible: true });
    await shown(named("button", "Revoke key", { within: access })).toMatchObject({ visible: true, disabled: true });

    await site.click(named("button", "Create agent key", { within: access }));
    await shown({ text: "Copy this key now. It is shown only once.", within: access }).toMatchObject({ visible: true });
    await shown({ text: "It has not been used yet.", exact: false, within: access }).toMatchObject({ visible: true });
    expect(await keysOf(users.mae.id)).toEqual([{ in_use: 1 }]);

    await site.open("/account#agent-access");
    await shown({ text: "Copy this key now. It is shown only once.", within: access }).toMatchObject({ count: 0 });
    await shown({ text: "It has not been used yet.", exact: false, within: access }).toMatchObject({ visible: true });
    await site.click(named("button", "Rotate agent key", { within: access }));
    await shown({ text: "New agent key created. The previous key stopped working immediately.", within: access }).toMatchObject({ visible: true });
    expect(await keysOf(users.mae.id)).toEqual([{ in_use: 0 }, { in_use: 1 }]);

    await site.click(named("button", "Revoke key", { within: access }));
    await shown({ text: "No agent key is in use.", within: access }).toMatchObject({ visible: true });
    await shown(named("button", "Create agent key", { within: access })).toMatchObject({ visible: true });
    await shown(named("button", "Revoke key", { within: access })).toMatchObject({ visible: true, disabled: true });
    expect(await keysOf(users.mae.id)).toEqual([{ in_use: 0 }, { in_use: 0 }]);
    await accessible();
  });
});

// spec/frontend/referralSettings.md, "Story: Keep the referral claim surface absent while referrals are deferred"
describe("Keep the referral claim surface absent", () => {
  // spec/frontend/referralSettings.md, "The claim surface renders only for an enabled program whose posting is activated"
  it("no referral section unless enabled", async () => {
    const referrals = named("heading", "Referral rewards");
    await signIn(users.ada.login, "/account");
    await site.hold("GET", "/api/v1/referrals/me");
    await site.open("/earnings");
    await shown(named("heading", "Payouts", { level: 1 })).toMatchObject({ visible: true });
    await shown({ text: "No awards yet" }).toMatchObject({ visible: true });
    await shown(referrals).toMatchObject({ count: 0 });
    await site.release("GET", "/api/v1/referrals/me");
    await expect.poll(async () => (await site.sent()).some((sent) => sent.path === "/api/v1/referrals/me")).toBe(true);
    await shown(referrals).toMatchObject({ count: 0 });

    await site.allow("^console Failed to load resource: the server responded with a status of 503", "^503 GET /api/v1/referrals/me$");
    await site.fail("GET", "/api/v1/referrals/me", 503, { error: "unavailable" });
    await site.open("/earnings");
    await shown({ text: "No awards yet" }).toMatchObject({ visible: true });
    await expect.poll(async () => (await site.sent()).filter((sent) => sent.path === "/api/v1/referrals/me").length).toBeGreaterThan(1);
    await shown(referrals).toMatchObject({ count: 0 });
    await shown({ text: "Referral rewards could not be loaded. Retry." }).toMatchObject({ count: 0 });
  });
});

// spec/settlement/slopDistribution.md, "Story: Post the newest funded tree within the growth cap and let members claim it"
describe("Show a member's own SLOP distribution on Payouts", () => {
  const distribution = named("region", "SLOP distribution");
  const slop = (whole: string) => `${whole}${"0".repeat(18)}`;
  const hex = (digit: string, length: number) => digit.repeat(length);
  const close = (period: string) => site.sql("INSERT INTO slop_distribution_closes(period,share_base,treasury_base,observed_at) VALUES(?,?,?,?)", period, slop("5000"), slop("15000"), "2027-01-04T00:00:00.000Z");
  const filing = async (period: string, kind: "original" | "correction", digest: string, entries: ReadonlyArray<readonly [number, "contributor" | "maintainer", string, string]>) => {
    const placed = entries.reduce((sum, [, , , amount]) => sum + BigInt(slop(amount)), 0n).toString();
    const correction = kind === "correction" ? ["The December weights omitted one funded project; corrected inputs.", String(users.root.id)] : [null, null];
    await site.sql(
      "INSERT INTO slop_distribution_filings(period,kind,mode,share_base,placed_before_base,total_base,placed_base,carry_base,input_digest,reason,actor_id,body,body_sha256,filed_at) VALUES(?,?,'dry_run',?,'0',?,?,'0',?,?,?,'{}',?,?)",
      period, kind, slop("5000"), placed, placed, hex(digest, 64), ...correction, hex(digest, 64), "2027-01-05T00:00:00.000Z",
    );
    for (const [githubId, role, project, amount] of entries)
      await site.sql("INSERT INTO slop_distribution_filing_entries(seq,github_id,role,project_id,amount_base) VALUES((SELECT seq FROM slop_distribution_filings WHERE input_digest = ?),?,?,?,?)", hex(digest, 64), String(githubId), role, project, slop(amount));
  };

  // spec/settlement/slopDistribution.md, "A member's row says computed, claimable or claimed, and never claimable before live"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/backend/walletSignIn.md, "A wallet session reaches only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out and the wallet sign-in switch"
  it("filed months show as computed, not yet claimable, and a failed read is unavailable", async () => {
    await site.view(1280, 900, false);
    await signIn(users.ada.login, "/earnings");
    await shown(named("heading", "SLOP distribution")).toMatchObject({ visible: true });
    await shown({ text: "No month filed yet.", within: distribution }).toMatchObject({ visible: true });
    await shown(named("link", "Buyback terms", { within: distribution })).toMatchObject({ href: "/buyback" });

    await close("2026-12");
    await filing("2026-12", "original", "a", [[users.ada.id, "contributor", "slop", "1250"], [users.ada.id, "maintainer", "escrow-guard", "300"], [users.lin.id, "contributor", "slop", "700"]]);
    await site.open("/earnings");
    await shown({ text: "December 2026 · Contributor", exact: false, within: distribution }).toMatchObject({ visible: true });
    await shown({ text: "December 2026 · Maintainer", exact: false, within: distribution }).toMatchObject({ visible: true });
    await shown({ text: "Computed, not yet claimable", within: distribution }).toMatchObject({ count: 2 });
    await shown({ text: "1,550 SLOP", within: distribution }).toMatchObject({ visible: true });
    await shown({ text: "Claimable now", within: distribution }).toMatchObject({ count: 0 });
    await shown(named("link", "Settings", { within: distribution })).toMatchObject({ href: "/account#wallets" });
    await shown({ text: "700", exact: false, within: distribution }).toMatchObject({ count: 0 });
    await accessible();

    await site.view(375, 812, false);
    await site.open("/earnings");
    await shown({ text: "Computed, not yet claimable", within: distribution }).toMatchObject({ count: 2 });
    await accessible();
    await site.view(1280, 900, false);

    await filing("2026-12", "correction", "b", [[users.ada.id, "contributor", "slop", "1000"], [users.lin.id, "contributor", "slop", "700"]]);
    await site.open("/earnings");
    await shown({ text: "December 2026 · Maintainer", exact: false, within: distribution }).toMatchObject({ count: 0 });
    await shown({ text: "1,000 SLOP", within: distribution }).toMatchObject({ visible: true });

    await site.allow("^console Failed to load resource: the server responded with a status of 503", "^503 GET /api/v1/slop-distribution/me$");
    await site.fail("GET", "/api/v1/slop-distribution/me", 503, { error: "unavailable" });
    await site.open("/earnings");
    await shown({ text: "SLOP distribution unavailable", within: distribution }).toMatchObject({ visible: true });
    await shown({ text: "1,000 SLOP", within: distribution }).toMatchObject({ count: 0 });
    await site.unfail("GET", "/api/v1/slop-distribution/me");
    await site.click(named("button", "Retry", { within: distribution }));
    await shown({ text: "1,000 SLOP", within: distribution }).toMatchObject({ visible: true });

    await signOut(users.ada.login);
    await signIn(users.mae.login, "/earnings");
    await shown({ text: "No SLOP was filed for your account.", within: distribution }).toMatchObject({ visible: true });
    await site.click(named("link", "Buyback terms", { within: distribution }));
    await at("/buyback");
    await shown({ text: "No SLOP the buyback buys goes to contributors.", exact: false }).toMatchObject({ visible: true });
  });

  // spec/settlement/slopDistribution.md, "A member's row says computed, claimable or claimed, and never claimable before live"; spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"
  it("a live tree shows the pinned wallet and no claimable amount until the claims are known", async () => {
    const wallet = `0x${hex("c", 40)}`;
    const binding = JSON.stringify({ distributor: `0x${hex("1", 40)}`, network: "robinhood-mainnet", deployBlock: 3, codeHash: `0x${hex("2", 64)}`, codeHashBlock: 3, token: "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae", tokenDecimals: 18, owner: `0x${hex("3", 40)}`, poster: `0x${hex("4", 40)}`, feeWallet: `0x${hex("5", 40)}`, referralPoster: `0x${hex("6", 40)}`, attester: "0x31b87d13f9091bc3b8a5cb6f45c8b3cb99ed6d70" });
    const watcher = JSON.stringify({ operator: `0x${hex("7", 40)}`, host: "ScheduledWorkflow", holdsSigningKey: false, heartbeatBlock: 4 });
    for (const [event, value] of [["set_mode", "dry_run"], ["record_binding", binding], ["record_watcher", watcher], ["record_activation", "{}"], ["set_mode", "live"]]) {
      await site.sql("INSERT INTO slop_distribution_config(event,value,recorded_at) VALUES(?,?,?)", event, value, "2027-01-05T00:00:00.000Z");
    }
    await site.sql("INSERT INTO slop_distribution_observations(kind,block,recorded_at) VALUES('finalized',7,?)", "2027-01-05T00:00:00.000Z");
    await close("2026-12");
    await filing("2026-12", "original", "d", [[users.ada.id, "contributor", "slop", "1250"]]);
    const root = `0x${hex("e", 64)}`;
    const body = JSON.stringify({ id: 1, period: "2026-12", live: true, merkleRoot: root, totalBase: slop("1250"), entries: [{ wallet, cumulativeBase: slop("1250") }] });
    const bodySha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body))), (byte) => byte.toString(16).padStart(2, "0")).join("");
    await site.sql("INSERT INTO slop_distribution_trees(id,period,live,network,merkle_root,total_base,entries,digest,finalized_block,body,body_sha256,built_at) VALUES(1,'2026-12',1,'robinhood-mainnet',?,?,?,?,7,?,?,?)", root, slop("1250"), JSON.stringify([{ actor: users.ada.id, wallet, amount: slop("1250") }]), hex("f", 64), body, bodySha256, "2027-01-06T00:00:00.000Z");
    await site.sql("INSERT INTO slop_distribution_pins(github_id,wallet,block,claim_id,record_sha256,tree_id,pinned_at) VALUES(?,?,7,?,?,1,?)", String(users.ada.id), wallet, `claim-${users.ada.id}`, hex("b", 64), "2027-01-06T00:00:00.000Z");
    await site.view(375, 812, false);
    await signIn(users.ada.login, "/earnings");
    await shown({ text: "Claim status unknown", within: distribution }).toMatchObject({ visible: true });
    await shown({ text: "Computed, not yet claimable", within: distribution }).toMatchObject({ count: 0 });
    await shown({ text: "Claimable now", within: distribution }).toMatchObject({ count: 0 });
    await shown({ text: "Claim wallet on Robinhood Chain:", within: distribution }).toMatchObject({ visible: true });
    await accessible();
  });
});

const receipt = (project: string, month: string, recipients: ReadonlyArray<readonly [string | null, string, string?]>, total: string) => ({
  anchor: `${project}-${month}`,
  projectId: project,
  project: `Project ${project}`,
  month,
  networkName: "Base",
  asset: "USDC",
  stable: true,
  contributors: recipients.length,
  total,
  fee: "1",
  feeExact: true,
  recipients: recipients.map(([login, received, githubUserId], index) => ({ login, received, githubUserId, transactions: [{ id: `0x${String(index).repeat(64)}`, url: `https://basescan.org/tx/0x${String(index).repeat(64)}` }] })),
  own: null,
  privateRecords: false,
  reserved: null,
  firstSentAt: `${month}-28T00:00:00.000Z`,
  lastSentAt: `${month}-28T00:00:00.000Z`,
  merges: null,
});

const boardRecord = {
  builtAt: "2026-12-01T12:00:00.000Z",
  money: { transfers: 0, paidUsdc: 0, allocatedUsdc: 0, unclaimedUsdc: 0, platformFeeCollected: true, pools: [] },
  projects: [],
  proposal: { projectId: "charter", cycleId: "2026-11", status: "paid", allocations: 0, capUsdc: 0, approvedUsdc: 0, generatedAt: "2026-12-01T00:00:00.000Z" },
  receipts: {
    builtAt: "2026-12-01T12:00:00.000Z",
    items: [
      receipt("charter", "2026-11", [[users.ada.login, "1,200.50", "9999"], [users.lin.login, "300", String(users.lin.id)]], "1,500.50"),
      receipt("ledger", "2026-11", [["ada-prior-login", "99.50", String(users.ada.id)], [users.ada.login, "0.50"]], "100"),
    ],
  },
};

// spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/settlement/publicRecords.md, "Story: Name a paid member on the earnings board only with their consent"
describe("See what members earned each month", () => {
  // spec/frontend/recordPages.md, "A month's totals are the sums of its published receipts, per asset, and its people paid count each recipient once"; spec/frontend/recordPages.md, "A member's row shows their name only when they chose to be named, and every other row is unnamed and still counted"; spec/frontend/recordPages.md, "Each month lists every member and every project with what they were paid"; spec/settlement/publicRecords.md, "A member is named on the earnings board only while their own saved choice is yes and their account is open and public"
  it("a paid member's name shows on the board only while they have it on", async () => {
    await site.serve("/data/record.json", 200, boardRecord);
    const members = named("region", "November 2026: members");
    const projects = named("region", "November 2026: projects");
    const adaLink = named("link", users.ada.login, { within: members });
    const notNamed = { text: "Not named", within: members };
    await site.open("/earnings-board");
    await shown(named("heading", "Earnings board", { level: 1 })).toMatchObject({ visible: true });
    await shown({ text: "1,600.50", exact: true }).toMatchObject({ visible: true });
    await shown({ text: "4", exact: true }).toMatchObject({ visible: true });
    await shown(notNamed).toMatchObject({ count: 4 });
    await shown({ text: "1,200.50 USDC", within: members }).toMatchObject({ visible: true });
    await shown({ text: "1,500.50 USDC", within: projects }).toMatchObject({ visible: true });
    await accessible();

    await signIn(users.ada.login, "/account#earnings-board");
    await site.click(named("button", "Show my name"));
    await shown(named("button", "Hide my name")).toMatchObject({ visible: true });
    await site.open("/earnings-board");
    await shown(adaLink).toMatchObject({ visible: true });
    await shown(notNamed).toMatchObject({ count: 3 });
    await shown({ text: "99.50 USDC", within: members }).toMatchObject({ visible: true });

    await site.open("/account#earnings-board");
    await site.click(named("button", "Hide my name"));
    await shown(named("button", "Show my name")).toMatchObject({ visible: true });
    await site.open("/earnings-board");
    await shown(notNamed).toMatchObject({ count: 4 });
    await shown(adaLink).toMatchObject({ count: 0 });
  });
});
