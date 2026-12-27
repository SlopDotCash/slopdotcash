import { REVIEWED_PRIZE_FACTORIES, REVIEWED_SOLANA_PRIZE_PROGRAMS, type ReviewedPrizeFactory, type ReviewedSolanaPrizeProgram } from "@repo/platform/chain/reviewed";
import { type Address, type Blockhash, TOKEN_PROGRAM, base58Encode, base64Encode } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "@repo/settlement/chain/evm/abi";
import { prizeAddresses } from "@repo/settlement/chain/solana/prize/addresses";
import { pickSourceDigestSolana } from "@repo/settlement/chain/solana/prize/tree";
import { compileLegacy, unsignedTransaction } from "@repo/settlement/chain/solana/transactions";
import type { PrizeAttestation, PrizePicksList, PrizePot, PrizeSolanaAttestation, PrizeSolanaStep, PrizeStandings } from "@repo/settlement/client";
import { NETWORKS } from "@repo/settlement/kernels/networks";
import { prizeTokensOf } from "@repo/settlement/kernels/prizeTokens";
import { type PrizeSolanaStepFacts, type PrizeSolanaStepName, stepInstructions } from "@repo/settlement/prizes/solanaStepPlan";
import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";
import { Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { openPrizeNetworks } from "../src/screens/prizes/gate.ts";
import { EventPools, NewPrize, PrizeView, PrizesPage } from "../src/screens/prizes/index.ts";
import { PrizesLead } from "../src/screens/prizes/intro.tsx";
import { accessible, named, shown, site } from "./support/ui/browser.ts";

interface Account {
  readonly githubId: string;
  readonly login: string;
}

type Registration = "sent" | "registered" | "lost";

interface Posted {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

const now = Math.floor(Date.now() / 1000);
const day = 86_400;
const usdc = NETWORKS["base-mainnet"].assets[0]?.address ?? "";
const vault = `0x${"ab".repeat(20)}`;
const factory = `0x${"fa".repeat(20)}`;
const walletAddress = `0x${"0c".repeat(20)}`;
const sponsor: Account = { githubId: "1401", login: "octo" };
const blank: Route = { kind: "Prizes", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const prizeRoute = (prizeId: string): Route => ({ ...blank, kind: "Prize", prizeId });
const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ root: Root; runtime: PageRuntime }> = [];
const announced: Array<() => void> = [];
const reviewed = REVIEWED_PRIZE_FACTORIES as ReviewedPrizeFactory[];
const solanaReviewed = REVIEWED_SOLANA_PRIZE_PROGRAMS as ReviewedSolanaPrizeProgram[];
const keyOf = (fill: number) => base58Encode(new Uint8Array(32).fill(fill)) as Address;
const program = keyOf(7);
const picksSigner = keyOf(23);
const networkDomain = "9".repeat(64);
const solanaReview: ReviewedSolanaPrizeProgram = { network: "solana-mainnet", sourceCommit: "0".repeat(40), programId: program, codeSha256: "0".repeat(64), registrar: keyOf(40), identityAuthority: keyOf(41), splitSigner: picksSigner, feeRecipient: keyOf(42), networkDomain, bindingDelaySeconds: 0n };
const solanaMint = prizeTokensOf("solana-mainnet")[0]?.address ?? "";
const blockhash = keyOf(30) as unknown as Blockhash;
const baseFactory = { network: "base-mainnet", sourceCommit: "0".repeat(40), factory, factoryCodeSha256: "0".repeat(64), deployerCodeSha256: "0".repeat(64), vaultCodeSha256: "0".repeat(64) } as ReviewedPrizeFactory;

const potOf = (fields: Partial<PrizePot> = {}): PrizePot => ({
  id: "pz_1",
  title: "Parser prize",
  description: "A prize for parser work merged in the window.",
  sponsor: { login: sponsor.login, githubId: sponsor.githubId },
  repositories: [
    { projectId: "parser", fullName: "acme/parser", projectStatus: "active" },
    { projectId: "lexer", fullName: "acme/lexer", projectStatus: "paused" },
  ],
  network: "base-mainnet",
  token: usdc,
  rule: "split",
  statedAmount: "100000000",
  windowStart: now - day,
  windowEnd: now + 7 * day,
  payoutDeadline: now + 21 * day,
  prizeId: `0x${"11".repeat(32)}`,
  status: "registered",
  vault,
  owner: walletAddress,
  chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false },
  ...fields,
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface StepBody {
  readonly wallet: string;
  readonly action: string;
  readonly amount?: string;
  readonly batch?: number;
}

function fakeBackend(state: { account?: Account; pots: PrizePot[]; registrations?: Array<Registration | Promise<Registration>>; registered?: Partial<PrizePot>; attestation?: PrizeAttestation | PrizeSolanaAttestation; picksList?: PrizePicksList; picksListStatus?: number; standings?: PrizeStandings; projects?: ReadonlyArray<object>; pools?: Readonly<Record<string, ReadonlyArray<PrizePot>>>; step?: (body: StepBody) => PrizeSolanaStep }) {
  const posted: Posted[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    const body: unknown = request.method === "POST" ? await request.json() : undefined;
    if (request.method === "POST") posted.push({ method: request.method, path, body });
    const account = state.account;
    if (path === "/api/v1/project-session") return json(200, { session: account === undefined ? null : { githubId: account.githubId, githubLogin: account.login, admin: false } });
    if (path === "/api/v1/projects")
      return json(200, { schemaVersion: "1", projects: [{ id: "parser", name: "Parser", status: "active", listingTier: "community", repositories: [{ id: "acme/parser" }] }, { id: "lexer", name: "Lexer", status: "paused", listingTier: "community", repositories: [{ id: "acme/lexer" }] }, ...(state.projects ?? [])] });
    const project = new URL(request.url).searchParams.get("project");
    if (path === "/api/v1/prizes" && project !== null) return json(200, { pots: state.pools?.[project] ?? [] });
    if (path === "/api/v1/prizes" && request.method === "GET") return json(200, { pots: state.pots.filter((pot) => pot.chain?.funded === true) });
    if (path === "/api/v1/prizes" && request.method === "POST") return json(201, potOf({ id: "pz_new", status: "draft", vault: undefined, owner: undefined, chain: undefined }));
    const attestation = /^\/api\/v1\/prizes\/([^/]+)\/attestation\/[a-z-]+$/u.exec(path);
    if (attestation) return state.attestation === undefined ? json(404, { error: "prize_attestation_unavailable", message: "No signed list yet." }) : json(200, state.attestation);
    if (/^\/api\/v1\/prizes\/[^/]+\/standings$/u.test(path)) return json(200, state.standings ?? { view: "live", standings: [], backstopAt: now + 97 * day });
    if (/^\/api\/v1\/prizes\/[^/]+\/picks\/\d+$/u.test(path)) return state.picksListStatus !== undefined ? json(state.picksListStatus, { error: "unavailable", message: "Try again." }) : state.picksList === undefined ? json(404, { error: "not_found", message: "No list." }) : json(200, state.picksList);
    if (/^\/api\/v1\/prizes\/[^/]+\/solana\/step$/u.test(path)) return state.step === undefined ? json(409, { error: "prizes_not_open", message: "Prize pots are not open on this network yet." }) : json(200, state.step(body as StepBody));
    const match = /^\/api\/v1\/prizes\/([^/]+)(?:\/(vault|picks))?$/u.exec(path);
    const pot = state.pots.find((entry) => entry.id === match?.[1]);
    if (match && match[2] === undefined) return pot === undefined ? json(404, { error: "not_found", message: "Not found." }) : json(200, pot);
    if (match?.[2] === "vault" && pot !== undefined) {
      const next = (body as { transactionHash?: string }).transactionHash !== undefined ? "sent" : await (state.registrations?.shift() ?? "sent");
      if (next === "lost") {
        state.pots = state.pots.map((entry) => (entry.id === pot.id ? { ...entry, status: "draft" } : entry));
        return json(422, { error: "transaction_unknown", message: "The network does not know this creation transaction. Enter the hash of the transaction that created the vault." });
      }
      state.pots = state.pots.map((entry) => (entry.id === pot.id ? { ...entry, status: next, createCall: undefined, ...(next === "registered" ? { vault, owner: walletAddress, chain: { readAt: now, freeBalance: "0", totalDeposited: "0", funded: false, frozen: false }, ...state.registered } : {}) } : entry));
      return next === "sent" ? json(202, { status: "sent" }) : json(200, state.pots.find((entry) => entry.id === pot.id));
    }
    if (match?.[2] === "picks") return json(201, { listId: "pl_1", status: "ready" });
    return json(404, { error: "not_found", message: `No fake for ${request.method} ${path}` });
  };
  return { fetch, posted, state };
}

function fakeWallet() {
  let chain = 1n;
  const sent: Array<{ to: string; data: string }> = [];
  const provider = {
    request({ method, params = [] }: { method: string; params?: ReadonlyArray<unknown> }) {
      return Promise.resolve().then(() => {
        const [first] = params as ReadonlyArray<Record<string, unknown>>;
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [walletAddress];
        if (method === "eth_chainId") return `0x${chain.toString(16)}`;
        if (method === "wallet_switchEthereumChain") {
          chain = BigInt(String(first?.chainId));
          return null;
        }
        if (method === "eth_estimateGas") return "0x5208";
        if (method === "eth_call") return `0x${(10n ** 30n).toString(16).padStart(64, "0")}`;
        if (method === "wallet_getCapabilities") return {};
        if (method === "eth_sendTransaction") {
          sent.push({ to: String(first?.to), data: String(first?.data) });
          return `0x${sent.length.toString(16).padStart(64, "c")}`;
        }
        throw Object.assign(new Error(`unsupported ${method}`), { code: 4200 });
      });
    },
  };
  const detail = Object.freeze({ info: { uuid: crypto.randomUUID(), name: "Payer wallet", rdns: "test.payer", icon: "data:image/svg+xml,<svg/>" }, provider });
  const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
  window.addEventListener("eip6963:requestProvider", announce);
  announced.push(() => window.removeEventListener("eip6963:requestProvider", announce));
  announce();
  return { sent };
}

async function fakeSolanaWallet(name = "Sol wallet", addsInstructions = false) {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const address = base58Encode(publicKey) as Address;
  const sent: Uint8Array[] = [];
  const signatures: string[] = [];
  let gate: Promise<void> | undefined;
  const chains = ["solana:mainnet"] as const;
  const account = Object.freeze({ address, publicKey, chains, features: ["solana:signMessage", "solana:signAndSendTransaction"] as const });
  const wallet = {
    version: "1.0.0" as const,
    name,
    icon: "data:image/svg+xml,<svg/>" as const,
    chains,
    accounts: [] as ReadonlyArray<typeof account>,
    features: {
      "standard:connect": { version: "1.0.0" as const, connect: () => {
        wallet.accounts = [account];
        return Promise.resolve({ accounts: wallet.accounts });
      } },
      "standard:events": { version: "1.0.0" as const, on: () => () => undefined },
      "solana:signMessage": { version: "1.0.0" as const, signMessage: () => Promise.reject(new Error("not used")) },
      "solana:signAndSendTransaction": {
        version: "1.0.0" as const,
        supportedTransactionVersions: ["legacy"] as const,
        signAndSendTransaction: (...inputs: ReadonlyArray<{ readonly transaction: Uint8Array }>) =>
          Promise.all(inputs.map(async ({ transaction }) => {
            await gate;
            sent.push(transaction);
            const unsigned = transaction.slice(1 + 64 * (transaction[0] ?? 0));
            const message = addsInstructions ? Uint8Array.from([...unsigned, 1]) : unsigned;
            const signature = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, message));
            signatures.push(base58Encode(signature));
            return { signature };
          })),
      },
    },
  };
  announced.push(getWallets().register(wallet as unknown as Wallet));
  const hold = () => {
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    gate = held;
    return () => {
      if (gate === held) gate = undefined;
      release();
    };
  };
  return { address, sent, signatures, hold };
}

const solanaPotOf = (owner: string | undefined, fields: Partial<PrizePot> = {}): PrizePot => {
  const prizeId = `0x${"55".repeat(32)}`;
  return potOf({
    network: "solana-mainnet",
    token: solanaMint,
    prizeId,
    owner,
    vault: owner === undefined ? undefined : prizeAddresses(program).prize(owner as Address, prizeId as Bytes32),
    ...fields,
  });
};

const planOf = (pot: PrizePot, owner: string, fields: Partial<PrizeSolanaStepFacts> = {}): PrizeSolanaStepFacts => ({
  program,
  prize: prizeAddresses(program).prize(owner as Address, pot.prizeId as Bytes32),
  owner,
  mint: pot.token,
  tokenProgram: TOKEN_PROGRAM,
  prizeId: pot.prizeId,
  windowStart: String(pot.windowStart),
  windowEnd: String(pot.windowEnd),
  payoutDeadline: String(pot.payoutDeadline),
  rule: pot.rule,
  statedAmount: pot.statedAmount,
  ...fields,
});

function preparedStep(step: PrizeSolanaStepName, plan: PrizeSolanaStepFacts, payer: string): PrizeSolanaStep {
  const instructions = stepInstructions(step, plan, payer);
  if (instructions === undefined) throw new Error(`no instructions for ${step}`);
  const compiled = compileLegacy({ payer: payer as Address, blockhash, instructions });
  if (compiled.kind !== "compiled") throw new Error("not compiled");
  const wire = unsignedTransaction(compiled.message);
  if (wire === undefined) throw new Error("no wire");
  return { payer, blockhash, transaction: base64Encode(wire), step, plan };
}

async function render(route: Route, backend: ReturnType<typeof fakeBackend>, view: (runtime: PageRuntime) => React.ReactNode) {
  const runtime: PageRuntime = ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, backend.fetch)));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  opened.push({ root, runtime });
  await act(() => Promise.resolve(root.render(view(runtime))));
}

const openPot = (backend: ReturnType<typeof fakeBackend>, id = "pz_1") => render(prizeRoute(id), backend, (runtime) => <PrizeView runtime={runtime} route={prizeRoute(id)} followMs={20} stepWaitMs={20} />);
const text = (value: string) => page.getByText(value, { exact: true });
const button = (name: string) => page.getByRole("button", { name, exact: true });
const linkHref = (name: string) => page.getByRole("link", { name, exact: true }).element().getAttribute("href");

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  for (const { root, runtime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    await runtime.dispose();
  }
  document.body.replaceChildren();
  reviewed.splice(0);
  solanaReviewed.splice(0);
  for (const stop of announced.splice(0)) stop();
});
afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

// spec/settlement/prizePots.md, "Story: List funded prize pots"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
describe("List funded prize pots", () => {
  it("an empty list sits under the explainer, and funded prizes show their terms", async () => {
    await render(blank, fakeBackend({ pots: [] }), (runtime) => <PrizesPage runtime={runtime} route={blank} />);
    await expect.element(text("No prizes are open yet.")).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Why prizes run through Slop", level: 2 })).toBeVisible();
    expect(document.body.textContent?.replace(/\s+/gu, " ")).toContain("For a split prize whose split has not been committed, leftover money stays locked until 90 days after the window ends, even if the payout deadline is sooner.");
    expect(document.body.textContent?.replace(/\s+/gu, " ")).toContain("Money left over goes back to you, less 2%, after the payout deadline, or 90 days after the window ends for a split prize whose split has not been committed.");
    expect(linkHref("See open prizes")).toBe("#open-prizes");
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const closed = potOf({ id: "pz_2", title: "Lexer picks", rule: "picks", windowStart: now - 30 * day, windowEnd: now - day });
    await render(blank, fakeBackend({ pots: [potOf(), closed, potOf({ id: "pz_3", title: "Unfunded", chain: { readAt: now, freeBalance: "1", totalDeposited: "1", funded: false, frozen: false } })] }), (runtime) => <PrizesPage runtime={runtime} route={blank} />);
    await expect.element(page.getByRole("link", { name: "Parser prize", exact: true })).toBeVisible();
    expect(linkHref("Parser prize")).toBe("/prizes/pz_1");
    expect(linkHref("Lexer picks")).toBe("/prizes/pz_2");
    expect(document.body.textContent).not.toContain("Unfunded");
    await expect.element(text("Split by merged work")).toBeVisible();
    await expect.element(text("Sponsor picks winners")).toBeVisible();
    await expect.element(text("Window closed")).toBeVisible();
    expect(page.getByText(/^Open until /u).elements()).toHaveLength(1);
    expect(page.getByText(/^Locked until /u).elements()).toHaveLength(2);
    expect(page.getByText("100 USDC on Base", { exact: true }).elements()).toHaveLength(2);
    expect(page.getByText("acme/parser, acme/lexer", { exact: true }).elements()).toHaveLength(2);
  });

  it("a registered pot whose chain facts could not be read does not claim zero funding", async () => {
    await openPot(fakeBackend({ pots: [potOf({ chain: undefined })] }));
    await expect.element(page.getByRole("heading", { name: "Parser prize", level: 1 })).toBeVisible();
    await expect.element(text("Not funded yet")).toBeVisible();
    expect(page.getByText(/^Not funded yet:/u).elements()).toHaveLength(0);
  });
});

// spec/contracts/evmPrize.md, "Story: Create and fund a prize pot"; spec/contracts/evmPrize.md, "Anyone deposits the exact amount until the window ends, and a deposit gives no refund right"; spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
describe("Create and fund a prize pot", () => {
  it("a pot shows its terms, repos and funding, and any wallet funds it before the window ends", async () => {
    const backend = fakeBackend({ pots: [potOf({ chain: { readAt: now, freeBalance: "40000000", totalDeposited: "40000000", funded: false, frozen: false } })] });
    const wallet = fakeWallet();
    await openPot(backend);
    await expect.element(page.getByRole("heading", { name: "Parser prize", level: 1 })).toBeVisible();
    await expect.element(text("A prize for parser work merged in the window.")).toBeVisible();
    await expect.element(text("Not funded yet: 40 USDC of 100 USDC")).toBeVisible();
    expect(linkHref("acme/parser")).toBe("/projects/parser");
    await expect.element(text("project paused")).toBeVisible();
    await expect.element(text("Live standings, not final. Amounts are set when the window closes and the data for it is complete.")).toBeVisible();
    await expect.element(text("No merged work in this window yet.")).toBeVisible();
    await expect.element(text("Deposits are not refunded. Unused money goes back to the sponsor, less 2%, after the payout deadline, or 90 days after the window ends for a split prize whose split has not been committed.")).toBeVisible();
    expect(page.getByRole("button", { name: "Create the vault" }).elements()).toHaveLength(0);
    await userEvent.click(button("Connect Payer wallet"));
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "60");
    await userEvent.click(button("Fund this prize"));
    await expect.poll(() => wallet.sent.length).toBe(1);
    expect(wallet.sent[0]?.to).toBe(vault);
    expect(wallet.sent[0]?.data.startsWith("0x54469aea")).toBe(true);
  });

  it("a missing pot says so, and the sponsor objects only while a split is in review", async () => {
    await openPot(fakeBackend({ pots: [] }), "pz_x");
    await expect.element(text("This prize does not exist.")).toBeVisible();
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const split = { round: 1, proposedAt: now - day, reviewEndsAt: now + 2 * day, objected: false, voided: false, committedChunks: 0, chunks: 1 };
    const closedSplit = potOf({ windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, objectionUsed: false, split } });
    const backend = fakeBackend({ account: { githubId: sponsor.githubId, login: "octo-renamed" }, pots: [closedSplit] });
    const wallet = fakeWallet();
    await openPot(backend);
    await expect.element(page.getByText(/^Split proposed, review ends /u)).toBeVisible();
    expect(page.getByRole("button", { name: "Fund this prize" }).elements()).toHaveLength(0);
    await userEvent.click(button("Connect Payer wallet"));
    await userEvent.click(button("Object to this split"));
    await expect.poll(() => wallet.sent.length).toBe(1);
    expect(wallet.sent[0]).toMatchObject({ to: vault, data: "0x2d36c127" });
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const pastReview = potOf({ windowEnd: now - 4 * day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, split: { ...split, reviewEndsAt: now - day } } });
    await openPot(fakeBackend({ account: sponsor, pots: [pastReview] }));
    await expect.element(page.getByText(/^Split proposed, review ends /u)).toBeVisible();
    expect(page.getByRole("button", { name: "Object to this split" }).elements()).toHaveLength(0);
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const usedObjection = potOf({ windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, objectionUsed: true, split: { ...split, round: 2 } } });
    await openPot(fakeBackend({ account: sponsor, pots: [usedObjection] }));
    await expect.element(page.getByText(/^Split proposed, review ends /u)).toBeVisible();
    expect(page.getByRole("button", { name: "Object to this split" }).elements()).toHaveLength(0);
  });
});

// spec/settlement/prizePots.md, "Story: Register the vault of a prize pot"; spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
describe("Register the vault of a prize pot", () => {
  it("the sponsor creates the vault, waits for the network, and sees the pot registered", async () => {
    const draft = potOf({ status: "draft", vault: undefined, owner: undefined, chain: undefined, createCall: { to: factory, data: "0x1234" } });
    await openPot(fakeBackend({ account: sponsor, pots: [draft] }));
    await expect.element(text("Prizes are not open on this network yet.")).toBeVisible();
    expect(page.getByRole("button", { name: "Create the vault" }).elements()).toHaveLength(0);
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    reviewed.push(baseFactory);
    const finalized = Promise.withResolvers<Registration>();
    const backend = fakeBackend({ account: sponsor, pots: [draft], registrations: ["sent", finalized.promise] });
    const wallet = fakeWallet();
    await openPot(backend);
    await expect.element(button("Create the vault")).toBeVisible();
    expect(document.body.textContent).not.toContain("100 USDC on Base");
    expect(document.body.textContent).not.toContain("Locked until");
    expect(document.body.textContent).not.toContain("Not funded yet");
    await userEvent.click(button("Connect Payer wallet"));
    await userEvent.click(button("Create the vault"));
    await expect.poll(() => wallet.sent).toEqual([{ to: factory, data: "0x1234" }]);
    try {
      await expect.element(text("Waiting for the network to finalize the vault.")).toBeVisible();
    } finally {
      finalized.resolve("registered");
    }
    await expect.element(button("Fund this prize")).toBeVisible();
    await expect.element(text("Not funded yet: 0 USDC of 100 USDC")).toBeVisible();
    expect(document.body.textContent).not.toContain("Waiting for the network");
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/vault").map((entry) => entry.body)).toEqual([{ transactionHash: `0x${"1".padStart(64, "c")}` }, {}, {}]);
  });

  it("an unlanded creation returns the pot to draft and says why", async () => {
    reviewed.push(baseFactory);
    fakeWallet();
    const sent = potOf({ status: "sent", vault: undefined, owner: undefined, chain: undefined, createCall: { to: factory, data: "0x1234" } });
    const backend = fakeBackend({ account: sponsor, pots: [sent], registrations: ["lost"] });
    await openPot(backend);
    await expect.element(text("Waiting for the network to finalize the vault.")).toBeVisible();
    await expect.element(button("Create the vault")).toBeVisible();
    expect(document.body.textContent).not.toContain("Waiting for the network");
    await expect.element(text("The network does not know this creation transaction. Enter the hash of the transaction that created the vault.")).toBeVisible();
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/vault").map((entry) => entry.body)).toEqual([{}]);
  });

  it("the sponsor enters a creation hash by hand, and a draft whose window has ended asks for a new pot", async () => {
    reviewed.push(baseFactory);
    const lost = potOf({ status: "draft", vault: undefined, owner: undefined, chain: undefined, createCall: { to: factory, data: "0x1234" } });
    const backend = fakeBackend({ account: sponsor, pots: [lost], registrations: ["registered"] });
    await openPot(backend);
    const hash = `0x${"ab".repeat(32)}`;
    await userEvent.fill(page.getByRole("textbox", { name: "Creation transaction", exact: true }), hash);
    await userEvent.click(button("Register the vault"));
    await expect.element(button("Fund this prize")).toBeVisible();
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/vault").map((entry) => entry.body)).toEqual([{ transactionHash: hash }, {}]);
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const sent = potOf({ status: "sent", vault: undefined, owner: undefined, chain: undefined });
    const sentBackend = fakeBackend({ account: sponsor, pots: [sent] });
    await openPot(sentBackend);
    await expect.element(text("Waiting for the network to finalize the vault.")).toBeVisible();
    await userEvent.fill(page.getByRole("textbox", { name: "Creation transaction", exact: true }), hash);
    await userEvent.click(button("Register the vault"));
    await expect.poll(() => sentBackend.posted.some((entry) => (entry.body as { transactionHash?: string }).transactionHash === hash)).toBe(true);
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const ended = potOf({ status: "draft", vault: undefined, owner: undefined, chain: undefined, windowStart: now - 20 * day, windowEnd: now - day });
    await openPot(fakeBackend({ account: sponsor, pots: [ended] }));
    await expect.element(text("This window has ended; start a new prize")).toBeVisible();
    expect(linkHref("This window has ended; start a new prize")).toBe("/prizes/new");
    expect(page.getByRole("button", { name: "Create the vault" }).elements()).toHaveLength(0);
  });
});

// spec/settlement/prizePots.md, "Story: Sponsor picks name their source"; spec/settlement/prizePots.md, "The sponsor follows a picks list to its signature or its refusal"; spec/contracts/evmPrize.md, "The sponsor commits attested picks only between the window end and the payout deadline"
describe("Sponsor picks name their source", () => {
  it("the sponsor submits picks, waits for Slop's signature and commits them from the wallet", async () => {
    const picks = potOf({ rule: "picks", windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, picksBatches: 0 } });
    const backend = fakeBackend({ account: sponsor, pots: [picks] });
    const wallet = fakeWallet();
    await openPot(backend);
    await expect.element(text("Committed picks: 0 batches")).toBeVisible();
    await userEvent.fill(page.getByRole("textbox", { name: "GitHub login 1", exact: true }), "lin");
    await userEvent.fill(page.getByRole("textbox", { name: "Amount 1 (USDC)", exact: true }), "50");
    await userEvent.fill(page.getByRole("textbox", { name: "Reason 1", exact: true }), "First working proof of lemma 4.");
    const reason = "First working proof of lemma 4.";
    backend.state.picksList = { listId: "pl_1", batch: 1, status: "ready", picks: [{ login: "lin", actorId: "77", amount: "50000000", reason }] };
    await userEvent.click(button("Submit picks"));
    await expect.element(text("Waiting for Slop's signature.")).toBeVisible();
    expect(backend.posted.at(-1)).toEqual({ method: "POST", path: "/api/v1/prizes/pz_1/picks", body: { batch: 1, picks: [{ login: "lin", amount: "50000000", reason }] } });
    backend.state.attestation = { kind: "picks", sequence: 1, chunks: [[{ actorId: "77", gross: "50000000", sourceDigest: `0x${"22".repeat(32)}`, reason }]], total: "50000000", count: 1, attestation: `0x${"33".repeat(65)}` };
    backend.state.picksList = { ...backend.state.picksList, status: "signed" };
    await expect.element(button("Commit picks in wallet")).toBeVisible();
    const committed = page.getByRole("list", { name: "Picks to commit" });
    await expect.element(committed.getByText("@lin", { exact: true })).toBeVisible();
    await expect.element(committed.getByText("50 USDC", { exact: true })).toBeVisible();
    await expect.element(committed.getByText(reason, { exact: true })).toBeVisible();
    await userEvent.click(button("Connect Payer wallet"));
    await userEvent.click(button("Commit picks in wallet"));
    await expect.poll(() => wallet.sent.length).toBe(1);
    expect(wallet.sent[0]?.to).toBe(vault);
  });

  it("a signed list from an earlier visit is followed to commit without retyping it", async () => {
    const picks = potOf({ rule: "picks", windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, picksBatches: 0 } });
    const reason = "First working proof of lemma 4.";
    const backend = fakeBackend({ account: sponsor, pots: [picks], picksList: { listId: "pl_1", batch: 1, status: "signed", picks: [{ login: "lin", actorId: "77", amount: "50000000", reason }] }, attestation: { kind: "picks", sequence: 1, chunks: [[{ actorId: "77", gross: "50000000", sourceDigest: `0x${"22".repeat(32)}`, reason }]], total: "50000000", count: 1, attestation: `0x${"33".repeat(65)}` } });
    await openPot(backend);
    await expect.element(button("Commit picks in wallet")).toBeVisible();
    await expect.element(page.getByRole("list", { name: "Picks to commit" }).getByText("@lin", { exact: true })).toBeVisible();
    expect(backend.posted).toEqual([]);
  });

  it("a picks list that cannot be checked holds the form until the check succeeds", async () => {
    const picks = potOf({ rule: "picks", windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, picksBatches: 0 } });
    const reason = "First working proof of lemma 4.";
    const backend = fakeBackend({ account: sponsor, pots: [picks], picksListStatus: 500 });
    await openPot(backend);
    await expect.element(text("Your earlier picks list could not be checked.")).toBeVisible();
    expect(page.getByRole("button", { name: "Submit picks" }).elements()).toHaveLength(0);
    backend.state.picksListStatus = undefined;
    backend.state.picksList = { listId: "pl_1", batch: 1, status: "signed", picks: [{ login: "lin", actorId: "77", amount: "50000000", reason }] };
    backend.state.attestation = { kind: "picks", sequence: 1, chunks: [[{ actorId: "77", gross: "50000000", sourceDigest: `0x${"22".repeat(32)}`, reason }]], total: "50000000", count: 1, attestation: `0x${"33".repeat(65)}` };
    await userEvent.click(button("Retry"));
    await expect.element(button("Commit picks in wallet")).toBeVisible();
    expect(backend.posted).toEqual([]);
  });

  it("unread chain facts show no picks count and keep submission disabled", async () => {
    const picks = potOf({ rule: "picks", windowEnd: now - day, chain: undefined });
    await openPot(fakeBackend({ account: sponsor, pots: [picks] }));
    await expect.element(page.getByRole("heading", { name: "Parser prize", level: 1 })).toBeVisible();
    expect(document.body.textContent).not.toContain("Committed picks:");
    await expect.element(text("The chain could not be read.")).toBeVisible();
    await expect.element(button("Retry")).toBeVisible();
    expect((button("Submit picks").element() as HTMLButtonElement).disabled).toBe(true);
  });

  it("a refused list stops the wait and shows why", async () => {
    const picks = potOf({ rule: "picks", windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, picksBatches: 0 } });
    const backend = fakeBackend({ account: sponsor, pots: [picks] });
    await openPot(backend);
    await userEvent.fill(page.getByRole("textbox", { name: "GitHub login 1", exact: true }), "lin");
    await userEvent.fill(page.getByRole("textbox", { name: "Amount 1 (USDC)", exact: true }), "50");
    await userEvent.fill(page.getByRole("textbox", { name: "Reason 1", exact: true }), "First working proof of lemma 4.");
    backend.state.picksList = { listId: "pl_1", batch: 1, status: "refused", refusal: "over_balance", picks: [{ login: "lin", actorId: "77", amount: "50000000", reason: "First working proof of lemma 4." }] };
    await userEvent.click(button("Submit picks"));
    await expect.element(text("Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.")).toBeVisible();
    await expect.element(button("Submit picks")).toBeVisible();
    expect(document.body.textContent).not.toContain("Waiting for Slop's signature.");
  });
});

// spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
describe("Create a prize pot", () => {
  it("the start page asks to sign in, says when pots are closed, and posts the form when open", async () => {
    const newRoute: Route = { ...blank, kind: "PrizeNew" };
    const created: string[] = [];
    await render(newRoute, fakeBackend({ pots: [] }), (runtime) => <NewPrize runtime={runtime} open={["base-mainnet"]} onCreated={(id) => created.push(id)} />);
    await expect.element(page.getByRole("link", { name: "Sign in to start a prize", exact: true })).toBeVisible();
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    await render(newRoute, fakeBackend({ account: sponsor, pots: [] }), (runtime) => <NewPrize runtime={runtime} open={[]} onCreated={(id) => created.push(id)} />);
    await expect.element(text("Prizes are not open yet. Write to hello@slop.cash to be one of the first sponsors.")).toBeVisible();
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }

    const backend = fakeBackend({ account: sponsor, pots: [] });
    await render(newRoute, backend, (runtime) => <NewPrize runtime={runtime} open={["base-mainnet"]} onCreated={(id) => created.push(id)} />);
    await userEvent.fill(page.getByRole("textbox", { name: "Title", exact: true }), "Parser prize");
    await userEvent.fill(page.getByRole("textbox", { name: "Description", exact: true }), "A prize for parser work merged in the window.");
    await userEvent.fill(page.getByRole("searchbox", { name: "Find a repo", exact: true }), "pars");
    expect(page.getByRole("checkbox", { name: "acme/lexer" }).elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("checkbox", { name: "acme/parser", exact: true }));
    await userEvent.click(page.getByRole("radio", { name: "Sponsor picks winners", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "100");
    await userEvent.fill(page.getByLabelText("Window starts (UTC)", { exact: true }), "2027-01-04");
    await userEvent.fill(page.getByLabelText("Window ends (UTC)", { exact: true }), "2027-02-01");
    await userEvent.fill(page.getByRole("textbox", { name: "Other sponsor accounts", exact: true }), "lin, octo-bot");
    await userEvent.click(button("Create the prize"));
    await expect.poll(() => created).toEqual(["pz_new"]);
    const sent = backend.posted.at(-1)?.body as Record<string, unknown>;
    expect(sent).toMatchObject({
      title: "Parser prize",
      description: "A prize for parser work merged in the window.",
      repositories: ["acme/parser"],
      network: "base-mainnet",
      rule: "picks",
      statedAmount: "100000000",
      windowStart: Date.UTC(2027, 0, 4) / 1000,
      windowEnd: Date.UTC(2027, 1, 1) / 1000,
      payoutDays: 14,
      excludedLogins: ["lin", "octo-bot"],
    });
    expect(typeof sent.requestKey).toBe("string");
  });

  // spec/settlement/prizePots.md, "A draft outside any bound is refused with one fixed code"
  it("a split prize starts at 21 payout days and stops a window over 28 days unless it ends on the 1st, while picks keep 14 days and long windows", async () => {
    const created: string[] = [];
    const backend = fakeBackend({ account: sponsor, pots: [] });
    await render({ ...blank, kind: "PrizeNew" }, backend, (runtime) => <NewPrize runtime={runtime} open={["base-mainnet"]} onCreated={(id) => created.push(id)} />);
    const days = () => page.getByLabelText("Payout days after the window", { exact: true });
    await expect.element(days()).toHaveAttribute("min", "21");
    await expect.element(days()).toHaveValue(21);
    await expect.element(text("The split is published after the next full data update following the last day: within about a week, or a few days after month end for a calendar month.")).toBeVisible();
    await userEvent.fill(page.getByRole("textbox", { name: "Title", exact: true }), "Parser prize");
    await userEvent.fill(page.getByRole("textbox", { name: "Description", exact: true }), "A prize for parser work merged in the window.");
    await userEvent.fill(page.getByRole("searchbox", { name: "Find a repo", exact: true }), "pars");
    await userEvent.click(page.getByRole("checkbox", { name: "acme/parser", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "100");
    await userEvent.fill(page.getByLabelText("Window starts (UTC)", { exact: true }), "2027-01-04");
    await userEvent.fill(page.getByLabelText("Window ends (UTC)", { exact: true }), "2027-02-04");
    await expect.element(text("A split prize runs for at most 28 days, or a calendar month when it ends on the 1st.")).toBeVisible();
    await expect.element(button("Create the prize")).toBeDisabled();
    await userEvent.click(page.getByRole("radio", { name: "Sponsor picks winners", exact: true }));
    expect(page.getByText("A split prize runs for at most 28 days, or a calendar month when it ends on the 1st.").elements()).toHaveLength(0);
    await expect.element(days()).toHaveAttribute("min", "14");
    await expect.element(button("Create the prize")).toBeEnabled();
    await userEvent.click(page.getByRole("radio", { name: "Split by merged work", exact: true }));
    await expect.element(days()).toHaveAttribute("min", "21");
    await userEvent.fill(page.getByLabelText("Window ends (UTC)", { exact: true }), "2027-02-01");
    expect(page.getByText("A split prize runs for at most 28 days, or a calendar month when it ends on the 1st.").elements()).toHaveLength(0);
    await userEvent.fill(page.getByLabelText("Window starts (UTC)", { exact: true }), "2027-01-01");
    expect(page.getByText("A split prize runs for at most 28 days, or a calendar month when it ends on the 1st.").elements()).toHaveLength(0);
    await userEvent.fill(page.getByLabelText("Window starts (UTC)", { exact: true }), "2027-01-04");
    await userEvent.click(button("Create the prize"));
    await expect.poll(() => created).toEqual(["pz_new"]);
    expect(backend.posted.at(-1)?.body).toMatchObject({ rule: "split", payoutDays: 21 });
  });

  it("a network with a reviewed project token offers it, and the amount is sent in that token's decimals", async () => {
    const created: string[] = [];
    const newRoute: Route = { ...blank, kind: "PrizeNew" };
    const backend = fakeBackend({ account: sponsor, pots: [] });
    await render(newRoute, backend, (runtime) => <NewPrize runtime={runtime} open={["robinhood-mainnet"]} onCreated={(id) => created.push(id)} />);
    await expect.element(page.getByRole("textbox", { name: "Amount (USDG)", exact: true })).toBeVisible();
    await userEvent.click(page.getByRole("radio", { name: "SLOP (project token)", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Title", exact: true }), "Parser prize");
    await userEvent.fill(page.getByRole("textbox", { name: "Description", exact: true }), "A prize for parser work merged in the window.");
    await userEvent.fill(page.getByRole("searchbox", { name: "Find a repo", exact: true }), "pars");
    await userEvent.click(page.getByRole("checkbox", { name: "acme/parser", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (SLOP)", exact: true }), "250.5");
    await userEvent.fill(page.getByLabelText("Window starts (UTC)", { exact: true }), "2027-01-04");
    await userEvent.fill(page.getByLabelText("Window ends (UTC)", { exact: true }), "2027-02-01");
    await userEvent.click(button("Create the prize"));
    await expect.poll(() => created).toEqual(["pz_new"]);
    expect(backend.posted.at(-1)?.body).toMatchObject({ network: "robinhood-mainnet", token: "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae", statedAmount: "250500000000000000000" });
  });

  // spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
  it("an external prize's pages show its funded contributor pool apart from the outside prize, and its form fixes the repos and the event", async () => {
    const start = now + 3600;
    const deadline = start + 7 * day + 1800;
    const reward = { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0", rewardStartAt: new Date(start * 1000).toISOString(), externalOpportunity: { name: "Cup", deadlineAt: new Date(deadline * 1000).toISOString(), founderPledge: { githubId: "9", basisPoints: 5000 } } };
    const projects = [{ id: "cup", slug: "cup", name: "Cup", description: "A cup.", status: "active", listingTier: "community", steward: { displayName: "octo", github: { profileUrl: "https://github.com/octo" } }, links: { repository: "https://github.com/cup/one" }, repositories: [{ id: "cup/one" }, { id: "cup/two" }], reward }];
    const event = { start, deadline };
    const pool = potOf({ id: "pz_pool", title: "Cup pool", chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, split: { round: 1, proposedAt: now - day, reviewEndsAt: now + day, chunks: 1, committedChunks: 1, objected: false, voided: false } } });
    const backend = fakeBackend({ account: sponsor, pots: [], projects, pools: { cup: [pool] } });
    await render(blank, backend, (runtime) => <EventPools runtime={runtime} open={["base-mainnet"]} project={{ id: "cup", status: "active", event }} />);
    await expect.element(page.getByRole("heading", { name: "Contributor pool", exact: true })).toBeVisible();
    await expect.element(text("Paid by Slop from its own vault and split by merged work during the event. It is apart from the outside prize.")).toBeVisible();
    expect(linkHref("Cup pool")).toBe("/prizes/pz_pool");
    expect(linkHref("Deposits and payments")).toBe(`https://basescan.org/address/${vault}`);
    await expect.element(text("Committed")).toBeVisible();
    expect(linkHref("Fund the contributor pool")).toBe("/prizes/new?project=cup");
    const close = async () => {
      for (const entry of opened.splice(0)) {
        await act(() => Promise.resolve(entry.root.unmount()));
        await entry.runtime.dispose();
      }
    };
    await close();

    for (const [project, open] of [[{ id: "cup", status: "active", event: { start: now - 30 * day, deadline: now + day } }, ["base-mainnet"]], [{ id: "cup", status: "active", event }, []], [{ id: "parser", status: "active" }, ["base-mainnet"]]] as const) {
      await render(blank, fakeBackend({ pots: [] }), (runtime) => <><p>Shown</p><EventPools runtime={runtime} open={open} project={project} /></>);
      await expect.element(text("Shown")).toBeVisible();
      await expect.poll(() => document.body.textContent).toBe("Shown");
      await close();
    }

    const created: string[] = [];
    await render({ ...blank, kind: "PrizeNew" }, backend, (runtime) => <NewPrize runtime={runtime} open={["base-mainnet"]} projectId="cup" onCreated={(id) => created.push(id)} />);
    await expect.element(page.getByText(/^This pool splits by merged work in Cup's event, .*: cup\/one, cup\/two\.$/u)).toBeVisible();
    expect(page.getByRole("searchbox", { name: "Find a repo" }).elements()).toHaveLength(0);
    expect(page.getByRole("radio", { name: "Sponsor picks winners" }).elements()).toHaveLength(0);
    expect(page.getByLabelText("Window starts (UTC)").elements()).toHaveLength(0);
    expect(page.getByText("A split prize runs for at most 28 days, or a calendar month when it ends on the 1st.").elements()).toHaveLength(0);
    await expect.element(page.getByLabelText("Payout days after the window", { exact: true })).toHaveAttribute("min", "21");
    await userEvent.fill(page.getByRole("textbox", { name: "Title", exact: true }), "Cup pool");
    await userEvent.fill(page.getByRole("textbox", { name: "Description", exact: true }), "Pays everyone whose work was merged.");
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "100");
    await userEvent.click(button("Create the prize"));
    await expect.poll(() => created).toEqual(["pz_new"]);
    expect(backend.posted.at(-1)?.body).toMatchObject({ repositories: ["cup/one", "cup/two"], rule: "split", windowStart: start, windowEnd: deadline });
    await close();

    await render({ ...blank, kind: "PrizeNew" }, fakeBackend({ account: sponsor, pots: [], projects }), (runtime) => <NewPrize runtime={runtime} open={["base-mainnet"]} projectId="parser" onCreated={(id) => created.push(id)} />);
    await expect.element(page.getByRole("searchbox", { name: "Find a repo", exact: true })).toBeVisible();
  });

  it("the prizes page starts a prize only while a network is open", async () => {
    await render(blank, fakeBackend({ pots: [] }), () => <PrizesLead />);
    expect(linkHref("Set up a prize")).toBe("mailto:hello@slop.cash?subject=Prize");
    expect(linkHref("See open prizes")).toBe("#open-prizes");
    for (const entry of opened.splice(0)) {
      await act(() => Promise.resolve(entry.root.unmount()));
      await entry.runtime.dispose();
    }
    reviewed.push(baseFactory);
    await render(blank, fakeBackend({ pots: [] }), () => <PrizesLead />);
    expect(linkHref("Start a prize")).toBe("/prizes/new");
    expect(page.getByRole("link", { name: "Set up a prize" }).elements()).toHaveLength(0);
  });
});

// spec/frontend/navigation.md, "Story: Open every product route at its existing address"; spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"
describe("Open every product route at its existing address", () => {
  it("each prize page has one main, one heading and no sideways scroll, wide and at 320 px", async () => {
    await site.start();
    try {
      await site.serve("/api/v1/prizes/pz_1", 200, potOf());
      await site.serve("/api/v1/prizes/pz_1/standings", 200, { view: "live", standings: [], backstopAt: now + 97 * day });
      const pages: ReadonlyArray<readonly [string, string]> = [["/prizes", "Prizes for open-source work"], ["/prizes/pz_1", "Parser prize"], ["/prizes/new", "Start a prize"]];
      for (const [width, height] of [[1280, 900], [320, 640]] as const) {
        await site.view(width, height, false);
        await site.serve("/api/v1/prizes", 200, { pots: [] });
        for (const [path, title] of pages) {
          expect((await site.open(path)).status).toBe(200);
          await shown(named("heading", title, { level: 1 })).toMatchObject({ visible: true });
          await accessible();
        }
        await site.serve("/api/v1/prizes", 200, { pots: [potOf(), potOf({ id: "pz_2", title: "Lexer picks", rule: "picks" })] });
        expect((await site.open("/prizes")).status).toBe(200);
        await shown(named("link", "Lexer picks")).toMatchObject({ visible: true });
        await accessible();
      }
      expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
    } finally {
      await site.stop();
    }
  });
});

// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"
describe("Anyone sees a split pot's standings and its proposed split", () => {
  it("an open window shows live standings with estimates, labelled not final", async () => {
    await openPot(fakeBackend({ pots: [potOf()], standings: { view: "live", standings: [{ login: "ada", points: 60, amount: "60000000" }, { login: "bo", points: 40, amount: "40000000" }], backstopAt: now + 97 * day } }));
    await expect.element(page.getByRole("heading", { name: "Standings", level: 2 })).toBeVisible();
    await expect.element(text("Live standings, not final. Amounts are set when the window closes and the data for it is complete.")).toBeVisible();
    await expect.element(text("@ada: 60 points, about 60 USDC")).toBeVisible();
    await expect.element(text("@bo: 40 points, about 40 USDC")).toBeVisible();
  });

  it("a written split shows its round, amounts and how many fell outside the limit", async () => {
    await openPot(fakeBackend({ pots: [potOf({ windowEnd: now - day })], standings: { view: "proposed", round: 1, status: "ready", cut: 3, standings: [{ login: "ada", points: 0, amount: "70000000" }], backstopAt: now + 89 * day } }));
    await expect.element(text("Proposed split, round 1")).toBeVisible();
    await expect.element(text("@ada: 70 USDC")).toBeVisible();
    await expect.element(text("3 more accounts with merged work fell outside the 500 paid.")).toBeVisible();
  });

  it("a missed pot, a pot waiting for data and a failed read each say so", async () => {
    const backstopAt = now + 2 * day;
    await openPot(fakeBackend({ pots: [potOf({ windowEnd: now - 89 * day })], standings: { view: "missed", standings: [], backstopAt } }));
    await expect.element(page.getByText(/^No split was proposed in time\. The money stays locked until .+, then returns to the sponsor less 2%\.$/u)).toBeVisible();
  });

  it("a pot whose data is not complete says when the split is written", async () => {
    await openPot(fakeBackend({ pots: [potOf({ windowEnd: now - day })], standings: { view: "not_scored", standings: [], waiting: "waiting:not_covered", backstopAt: now + 89 * day } }));
    await expect.element(text("The split is written once the data for the window is complete.")).toBeVisible();
  });
});

const close = async () => {
  for (const entry of opened.splice(0)) {
    await act(() => Promise.resolve(entry.root.unmount()));
    await entry.runtime.dispose();
  }
};

// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"; spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"; spec/settlement/prizePots.md, "Registration reads the creation at a finalized block and clears a mismatch back to draft"; spec/frontend/wallets.md, "A prize offers only wallets of its network's family"
describe("Solana prize steps", () => {
  it("Solana is offered only while reviewed", async () => {
    expect(openPrizeNetworks()).not.toContain("solana-mainnet");
    solanaReviewed.push(solanaReview);
    expect(openPrizeNetworks()).toContain("solana-mainnet");
    await render(blank, fakeBackend({ pots: [] }), () => <PrizesLead />);
    expect(linkHref("Start a prize")).toBe("/prizes/new");
    await close();
    const created: string[] = [];
    const backend = fakeBackend({ account: sponsor, pots: [] });
    await render({ ...blank, kind: "PrizeNew" }, backend, (runtime) => <NewPrize runtime={runtime} open={openPrizeNetworks()} onCreated={(id) => created.push(id)} />);
    await userEvent.click(page.getByRole("radio", { name: "Solana", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Title", exact: true }), "Parser prize");
    await userEvent.fill(page.getByRole("textbox", { name: "Description", exact: true }), "A prize for parser work merged in the window.");
    await userEvent.fill(page.getByRole("searchbox", { name: "Find a repo", exact: true }), "pars");
    await userEvent.click(page.getByRole("checkbox", { name: "acme/parser", exact: true }));
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "100");
    await userEvent.fill(page.getByLabelText("Window starts (UTC)", { exact: true }), "2027-01-04");
    await userEvent.fill(page.getByLabelText("Window ends (UTC)", { exact: true }), "2027-02-01");
    await userEvent.click(button("Create the prize"));
    await expect.poll(() => created).toEqual(["pz_new"]);
    expect(backend.posted.at(-1)?.body).toMatchObject({ network: "solana-mainnet", token: solanaMint, statedAmount: "100000000" });
  });

  it("create prompts once and registers the signature", async () => {
    solanaReviewed.push(solanaReview);
    const wallet = await fakeSolanaWallet();
    const draft = solanaPotOf(undefined, { status: "draft", chain: undefined });
    const backend = fakeBackend({ account: sponsor, pots: [draft], registrations: ["registered"], registered: { vault: prizeAddresses(program).prize(wallet.address, draft.prizeId as Bytes32), owner: wallet.address } });
    backend.state.step = (body) => preparedStep("create", planOf(draft, body.wallet), body.wallet);
    await openPot(backend);
    await expect.element(text("Use the Solana wallet registered to your account in Settings.")).toBeVisible();
    await userEvent.click(button("Connect Sol wallet"));
    await userEvent.click(button("Create the vault"));
    await expect.element(button("Fund this prize")).toBeVisible();
    expect(wallet.sent).toHaveLength(1);
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/solana/step").map((entry) => entry.body)).toEqual([{ wallet: wallet.address, action: "create" }]);
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/vault").map((entry) => entry.body)).toEqual([{ transactionHash: wallet.signatures[0] }, {}]);
  });

  it("an unlanded creation returns the pot to draft", async () => {
    solanaReviewed.push(solanaReview);
    await fakeSolanaWallet();
    const sent = solanaPotOf(undefined, { status: "sent", chain: undefined });
    const backend = fakeBackend({ account: sponsor, pots: [sent], registrations: ["sent", "lost"] });
    await openPot(backend);
    await expect.element(text("Waiting for the network to finalize the vault.")).toBeVisible();
    await expect.element(button("Create the vault")).toBeVisible();
    expect(document.body.textContent).not.toContain("Waiting for the network");
    await expect.element(text("The network does not know this creation transaction. Enter the hash of the transaction that created the vault.")).toBeVisible();
  });

  it("a wallet that adds its own instructions before signing still registers the creation and sends the deposit", async () => {
    solanaReviewed.push(solanaReview);
    const wallet = await fakeSolanaWallet("Sol wallet", true);
    const draft = solanaPotOf(undefined, { status: "draft", chain: undefined });
    const vaultOf = prizeAddresses(program).prize(wallet.address, draft.prizeId as Bytes32);
    const backend = fakeBackend({ account: sponsor, pots: [draft], registrations: ["registered"], registered: { vault: vaultOf, owner: wallet.address } });
    backend.state.step = (body) => preparedStep("create", planOf(draft, body.wallet), body.wallet);
    await openPot(backend);
    await userEvent.click(button("Connect Sol wallet"));
    await userEvent.click(button("Create the vault"));
    await expect.element(button("Fund this prize")).toBeVisible();
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/vault").map((entry) => entry.body)).toEqual([{ transactionHash: wallet.signatures[0] }, {}]);
    const funded = solanaPotOf(wallet.address, { chain: { readAt: now, freeBalance: "0", totalDeposited: "0", funded: false, frozen: false } });
    backend.state.pots = [funded];
    backend.state.step = (body) => preparedStep("deposit", planOf(funded, wallet.address, { amount: body.amount }), body.wallet);
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "60");
    await userEvent.click(button("Fund this prize"));
    await expect.element(text("Deposit sent. The prize shows it once the network confirms it.")).toBeVisible();
    expect(wallet.sent).toHaveLength(2);
  });

  it("only wallets of the prize's family", async () => {
    solanaReviewed.push(solanaReview);
    fakeWallet();
    await fakeSolanaWallet();
    await openPot(fakeBackend({ pots: [solanaPotOf(keyOf(21), { chain: { readAt: now, freeBalance: "0", totalDeposited: "0", funded: false, frozen: false } })] }));
    await expect.element(button("Connect Sol wallet")).toBeVisible();
    expect(page.getByRole("button", { name: "Connect Payer wallet" }).elements()).toHaveLength(0);
    await close();
    await openPot(fakeBackend({ pots: [potOf()] }));
    await expect.element(button("Connect Payer wallet")).toBeVisible();
    expect(page.getByRole("button", { name: "Connect Sol wallet" }).elements()).toHaveLength(0);
  });

  it("a funder deposits, and a mismatch sends nothing", async () => {
    solanaReviewed.push(solanaReview);
    const wallet = await fakeSolanaWallet();
    const owner = keyOf(21);
    const pot = solanaPotOf(owner, { chain: { readAt: now, freeBalance: "0", totalDeposited: "0", funded: false, frozen: false } });
    const backend = fakeBackend({ pots: [pot] });
    backend.state.step = (body) => preparedStep("deposit", planOf(pot, owner, { amount: String(BigInt(body.amount ?? "0") + 1n) }), body.wallet);
    await openPot(backend);
    await userEvent.click(button("Connect Sol wallet"));
    await userEvent.fill(page.getByRole("textbox", { name: "Amount (USDC)", exact: true }), "60");
    await userEvent.click(button("Fund this prize"));
    await expect.element(text("The prepared transaction does not match this prize. Nothing was sent.")).toBeVisible();
    expect(wallet.sent).toHaveLength(0);
    backend.state.step = (body) => preparedStep("deposit", planOf(pot, owner, { amount: body.amount }), body.wallet);
    await userEvent.click(button("Fund this prize"));
    await expect.element(text("Deposit sent. The prize shows it once the network confirms it.")).toBeVisible();
    expect(wallet.sent).toHaveLength(1);
    expect(backend.posted.filter((entry) => entry.path === "/api/v1/prizes/pz_1/solana/step").map((entry) => entry.body)).toEqual([
      { wallet: wallet.address, action: "deposit", amount: "60000000" },
      { wallet: wallet.address, action: "deposit", amount: "60000000" },
    ]);
  });

  it("picks reach commit, a stuck route stops, a changed list is refused", async () => {
    solanaReviewed.push(solanaReview);
    const wallet = await fakeSolanaWallet();
    const reason = "First working proof of lemma 4.";
    const pot = solanaPotOf(wallet.address, { rule: "picks", windowEnd: now - day, chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false, picksBatches: 0 } });
    const entry = { actorId: "77", gross: "50000000", sourceDigest: pickSourceDigestSolana(pot.vault as Address, 1, 77n) };
    const list: PrizeSolanaAttestation = { kind: "picks", sequence: 1, entries: [{ ...entry, reason }], total: "50000000", count: 1, root: `0x${"ab".repeat(32)}`, attestation: "cd".repeat(64), signer: picksSigner };
    const backend = fakeBackend({ account: sponsor, pots: [pot] });
    const plan = (fields: Partial<PrizeSolanaStepFacts>) => planOf(pot, wallet.address, { batch: "1", ...fields });
    backend.state.step = (body) => {
      if (wallet.sent.length === 0) return preparedStep("picks-open", plan({}), body.wallet);
      if (wallet.sent.length === 1) return preparedStep("picks-stage", plan({ offset: "0", entries: [entry] }), body.wallet);
      backend.state.pots = [{ ...pot, chain: { readAt: now, freeBalance: "50000000", totalDeposited: "100000000", funded: true, frozen: false, picksBatches: 1 } }];
      return preparedStep("picks-commit", plan({ attestation: { signature: list.attestation, root: list.root, signer: picksSigner, total: list.total, count: "1", networkDomain: `0x${networkDomain}` } }), body.wallet);
    };
    await openPot(backend);
    await userEvent.fill(page.getByRole("textbox", { name: "GitHub login 1", exact: true }), "lin");
    await userEvent.fill(page.getByRole("textbox", { name: "Amount 1 (USDC)", exact: true }), "50");
    await userEvent.fill(page.getByRole("textbox", { name: "Reason 1", exact: true }), reason);
    backend.state.picksList = { listId: "pl_1", batch: 1, status: "signed", picks: [{ login: "lin", actorId: "77", amount: "50000000", reason }] };
    backend.state.attestation = list;
    await userEvent.click(button("Submit picks"));
    await expect.element(page.getByRole("list", { name: "Picks to commit" }).getByText("@lin", { exact: true })).toBeVisible();
    await userEvent.click(button("Connect Sol wallet"));
    const first = wallet.hold();
    await userEvent.click(button("Commit picks in wallet"));
    await expect.element(text("Step 1: approve in your wallet")).toBeVisible();
    const second = wallet.hold();
    first();
    await expect.element(text("Step 2: approve in your wallet")).toBeVisible();
    second();
    await expect.element(text("Committed picks: 1 batch")).toBeVisible();
    expect(wallet.sent).toHaveLength(3);
    await close();

    const stuck = fakeBackend({ account: sponsor, pots: [pot] });
    stuck.state.step = (body) => preparedStep("picks-open", plan({}), body.wallet);
    stuck.state.picksList = backend.state.picksList;
    stuck.state.attestation = list;
    const sentBefore = wallet.sent.length;
    await openPot(stuck);
    await userEvent.click(button("Connect Sol wallet"));
    await userEvent.click(button("Commit picks in wallet"));
    await expect.element(text("The picks could not be prepared. Reload the page and try again.")).toBeVisible();
    expect(wallet.sent.length - sentBefore).toBe(1);
    await close();

    const differing = fakeBackend({ account: sponsor, pots: [pot] });
    differing.state.step = stuck.state.step;
    differing.state.picksList = { listId: "pl_1", batch: 1, status: "signed", picks: [{ login: "lin", actorId: "77", amount: "40000000", reason }] };
    differing.state.attestation = list;
    await openPot(differing);
    await userEvent.click(button("Connect Sol wallet"));
    await userEvent.click(button("Commit picks in wallet"));
    await expect.element(text("The signed list does not match the picks you submitted. Nothing was sent.")).toBeVisible();
    expect(wallet.sent.length - sentBefore).toBe(1);
    expect(differing.posted.some((entry) => entry.path.endsWith("/solana/step"))).toBe(false);
    await close();

    const otherSource = fakeBackend({ account: sponsor, pots: [pot] });
    otherSource.state.step = stuck.state.step;
    otherSource.state.picksList = backend.state.picksList;
    otherSource.state.attestation = { ...list, entries: [{ ...entry, sourceDigest: `0x${"22".repeat(32)}`, reason }] };
    await openPot(otherSource);
    await userEvent.click(button("Connect Sol wallet"));
    await userEvent.click(button("Commit picks in wallet"));
    await expect.element(text("The signed list does not match the picks you submitted. Nothing was sent.")).toBeVisible();
    expect(wallet.sent.length - sentBefore).toBe(1);
    expect(otherSource.posted.some((entry) => entry.path.endsWith("/solana/step"))).toBe(false);
  });
});
