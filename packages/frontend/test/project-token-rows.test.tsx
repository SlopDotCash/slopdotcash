// @vitest-environment happy-dom
// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"; spec/frontend/projections.md, "Story: Let anyone fund a project from its public page and see who funded"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { scheduler } from "node:timers/promises";
import { Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import type { NamedRewardAsset } from "../src/kernels/assetText.ts";
import { CycleArchivePage } from "../src/screens/cycles/CycleArchivePage.tsx";
import { EscrowFunding } from "../src/screens/funding/vault/EscrowFunding.tsx";
import { ProfilePayments } from "../src/screens/profiles/ProfilePayments.tsx";
import { projectAsset, projectName } from "../src/screens/projects/index.ts";
import { bootedRegistry } from "../src/reads/registry.vibe";
import type { FundingProject } from "../src/screens/funding/vault/project.schema.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousAct = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ readonly root: Root; readonly runtime: PageRuntime }> = [];
const route: Route = { kind: "Unknown", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };

const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Live = {
  readonly project: FundingProject;
  readonly asset: NamedRewardAsset;
  readonly vault: unknown;
  readonly deposits: unknown;
};

const tinyMint = "2AF7CqwieUjUPALL7icuZtL3X7wENdjUjGBMmfV2pump";
const tinyVault = "3ELrfC5SDeoSuf9Zn9BEYUAxkxJasj7mBW2bHPuhBJCr";
const teeny: Live = {
  project: {
    id: "teeny-s-brain",
    slug: "teeny-s-brain",
    reward: { kind: "monthly-pool", chain: "solana", monthlyCapMinor: "333333000000", monthlyCapDisplay: "333,333 TINY" },
    escrow: {
      chain: "solana",
      feeMode: "deduct-from-gross",
      deployments: [
        {
          network: "solana-mainnet",
          vault: tinyVault,
          asset: tinyMint,
          owner: "B2nP9ufqx8e2ER5hYKc5zy6CiXwHmyTYAbwC6rxnWKhE",
          programId: "7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ",
          projectPda: "5z4dCKhJALSuxzm1H12UxBr863cJxPjamcDFVEU36jeZ",
        },
      ],
    },
  },
  asset: { network: "solana", kind: "token", address: tinyMint, symbol: "TINY", decimals: 6 },
  vault: {
    projectId: "teeny-s-brain",
    snapshots: [
      {
        projectId: "teeny-s-brain",
        network: "solana-mainnet",
        chain: "solana",
        vault: tinyVault,
        assetAddress: tinyMint,
        assetDecimals: 6,
        totalDeposited: "333333000000",
        totalPaid: "1362529050",
        totalPayoutFees: "27806716",
        totalGrossWithdrawn: "0",
        totalWithdrawalFees: "0",
        freeBalance: "0",
        reservedPrincipal: null,
        reservedFees: null,
        accruedFees: "27806716",
        reserved: "331942664234",
        blockNumber: "480148317",
        blockTime: "2026-12-11T09:15:15.000Z",
        observedAt: "2026-12-11T09:15:17.000Z",
      },
    ],
    staleAfterMs: 1_800_000,
    servedAt: "2026-12-11T09:16:21.055Z",
  },
  deposits: {
    projectId: "teeny-s-brain",
    deposits: [
      {
        id: "solana-mainnet:5shSHTVinhM9nLBiC8ZZZ5XjNQKE5coT8M7n3vUr9P9PF5CBxS8BHVhJFM2vGLU8muhMrL27LVBPT3Q76tqLoUov:2",
        projectId: "teeny-s-brain",
        network: "solana-mainnet",
        chain: "solana",
        vault: tinyVault,
        depositor: "B2nP9ufqx8e2ER5hYKc5zy6CiXwHmyTYAbwC6rxnWKhE",
        githubLogin: "teenydroid",
        amountBase: "333333000000",
        assetAddress: tinyMint,
        assetDecimals: 6,
        transactionId: "5shSHTVinhM9nLBiC8ZZZ5XjNQKE5coT8M7n3vUr9P9PF5CBxS8BHVhJFM2vGLU8muhMrL27LVBPT3Q76tqLoUov",
        depositedAt: "2026-11-11T13:29:14.000Z",
      },
    ],
    total: 1,
    servedAt: "2026-12-11T09:15:55.380Z",
  },
};

const flyToken = "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c";
const flyVault = "0x6fab5c484af57ab54dfe0d7ec628e05f2a813c89";
const fly: Live = {
  project: {
    id: "fly-ai",
    slug: "fly-ai",
    reward: { kind: "monthly-pool", chain: "robinhood", monthlyCapMinor: "530000000000000000000000", monthlyCapDisplay: "530,000 FLYAI" },
    escrow: {
      chain: "robinhood",
      feeMode: "deduct-from-gross",
      deployments: [{ network: "robinhood-mainnet", vault: flyVault, asset: flyToken, owner: "0x625862521777e19ad54ce6c7abed9ca54d6589ea" }],
    },
  },
  asset: { network: "robinhood", kind: "token", address: flyToken, symbol: "FLYAI", decimals: 18 },
  vault: {
    projectId: "fly-ai",
    snapshots: [
      {
        projectId: "fly-ai",
        network: "robinhood-mainnet",
        chain: "robinhood",
        vault: flyVault,
        assetAddress: flyToken,
        assetDecimals: 18,
        totalDeposited: "530000000000000000000000",
        totalPaid: "0",
        totalPayoutFees: "0",
        totalGrossWithdrawn: "0",
        totalWithdrawalFees: "0",
        freeBalance: "530000000000000000000000",
        reservedPrincipal: "0",
        reservedFees: "0",
        accruedFees: "0",
        reserved: null,
        blockNumber: "135399437",
        blockTime: "2026-12-11T09:00:16.000Z",
        observedAt: "2026-12-11T09:15:26.000Z",
      },
    ],
    staleAfterMs: 1_800_000,
    servedAt: "2026-12-11T09:18:57.897Z",
  },
  deposits: {
    projectId: "fly-ai",
    deposits: [
      {
        id: "robinhood-mainnet:0xb655a6a570cca453a31a7507356b3293ee01f1ddafee58ea033fa8d5f277e69d:13",
        projectId: "fly-ai",
        network: "robinhood-mainnet",
        chain: "robinhood",
        vault: flyVault,
        depositor: "0x625862521777e19ad54ce6c7abed9ca54d6589ea",
        githubLogin: "alextitonis",
        amountBase: "530000000000000000000000",
        assetAddress: flyToken,
        assetDecimals: 18,
        transactionId: "0xb655a6a570cca453a31a7507356b3293ee01f1ddafee58ea033fa8d5f277e69d",
        depositedAt: "2026-11-17T09:27:54.000Z",
      },
    ],
    total: 1,
    servedAt: "2026-12-11T09:15:57.976Z",
  },
};

const registered = (id: string, name: string, owner: string, repository: string, monthlyCapMinor: string, monthlyCapDisplay: string, rewardAsset: NamedRewardAsset) => ({
  id,
  slug: id,
  name,
  description: name,
  status: "active",
  listingTier: "community",
  steward: { displayName: owner, github: { profileUrl: `https://github.com/${owner}` } },
  links: { repository: `https://github.com/${repository}` },
  repositories: [{ id: repository }],
  reward: { kind: "monthly-pool", monthlyCapMinor, monthlyCapDisplay, chain: rewardAsset.network },
  rewardAsset,
});

const epyhMint = "ABkr21iDncsKabf4CVfXuvkUjCWQkJszGyASL9M7pump";
const solanaUsdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const registry = {
  schemaVersion: "1",
  projects: [
    registered("teeny-s-brain", "Teeny's brain", "teenydroid", "teenydroid/brain", "333333000000", "333,333 TINY", teeny.asset),
    registered("hyperliquid-source", "Hyperliquid Source", "lalalune", "lalalune/hyperliquid-source", "10000000000000", "10,000,000 EPYH", { network: "solana", kind: "token", address: epyhMint, symbol: "EPYH", decimals: 6 }),
    registered("eliza", "Eliza", "elizaOS", "elizaOS/eliza", "500000000", "$500", { network: "solana", kind: "stablecoin", address: solanaUsdc, symbol: "USDC", decimals: 6 }),
  ],
  restrictions: [],
};

const paid = (projectId: string, signature: string, assetAddress: string, netBase: string, indexedAt: string) => ({
  id: `solana-mainnet:${signature}:5`,
  projectId,
  network: "solana-mainnet",
  chain: "solana" as const,
  contributionMonth: "2026-11",
  assetAddress,
  assetDecimals: 6,
  netBase,
  transactionId: signature,
  indexedAt,
});

const vaultPayments = {
  payments: [
    paid("eliza", "5sFmzZXCy7pHn3dXiB8oNp7jpy4GmqPeC7bEE9c8xXPof9fYd5rm8PM7gckmbxaVuVAXepGLY5vk2u8LEyW5hD6W", solanaUsdc, "1189320", "2026-12-06T09:00:20.986Z"),
    paid("teeny-s-brain", "2fC4KKS5n9xDV263TaoSFdMQTugqe6MZcbDMF1DWQnuc1RGetDSsyyomZznyi87pT13mwnQMRQ37C2c27Mr8GZr7", tinyMint, "1021896788", "2026-12-06T09:55:21.981Z"),
    paid("hyperliquid-source", "3pjHW1qt581Dy6vxDkqAakmXYSJxYEdJTbR4AWwgV24tXy3NZBHR3eczjY5qyZHuicj7UuQ6EbeFdiWVr3NZzZVb", epyhMint, "208814493895", "2026-12-06T13:55:20.383Z"),
  ],
  through: 341,
  next: null,
  total: 3,
};

function answer(path: string): Response {
  if (path === "/api/v1/project-session") return jsonResponse(200, { session: null });
  if (path === "/api/v1/projects") return jsonResponse(200, registry);
  if (path === "/data/cycles/index.json") return jsonResponse(200, { schemaVersion: "1", generatedAt: "2026-12-10T23:43:00.857Z", cycles: [] });
  if (path === "/api/v1/payments/vault-payments") return jsonResponse(200, vaultPayments);
  for (const live of [teeny, fly]) {
    if (path === `/api/v1/payments/projects/${live.project.id}/vault`) return jsonResponse(200, live.vault);
    if (path === `/api/v1/payments/projects/${live.project.id}/deposits`) return jsonResponse(200, live.deposits);
  }
  return jsonResponse(503, { error: "unavailable" });
}

const fetcher: typeof globalThis.fetch = (input) => Promise.resolve(answer(new URL(input instanceof Request ? input.url : String(input), "https://slop.cash").pathname));

function runtime(): PageRuntime {
  return ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
}

async function shown(view: (page: PageRuntime) => React.ReactNode): Promise<HTMLElement> {
  const page = runtime();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  opened.push({ root, runtime: page });
  await act(() => Promise.resolve(root.render(view(page))));
  for (let round = 0; round < 12; round += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
  return host;
}

const render = (live: Live, asset: NamedRewardAsset | undefined) => shown((page) => <EscrowFunding runtime={page} project={live.project} listing={{ active: true, rewardAsset: asset, networkPays: () => true }} />);

const paymentRows = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('[aria-label="Finalized project payments"] li')].map((row) => row.textContent ?? "");

const fundedBy = (host: HTMLElement) => host.querySelector<HTMLElement>('[aria-label="Funded by"]')?.querySelector('[aria-label="Exact amount"]')?.textContent ?? "";
const vaultTotal = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll<HTMLElement>("div, dt, dd, span, p")].find((node) => node.textContent?.trim() === label)?.parentElement?.textContent ?? "";

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  (window as unknown as { readonly happyDOM: { setURL(url: string): void } }).happyDOM.setURL("https://slop.cash/projects/teeny-s-brain");
  vi.stubGlobal("fetch", fetcher);
});

afterEach(async () => {
  for (const { root, runtime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    await runtime.dispose();
  }
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previousAct;
  vi.unstubAllGlobals();
});

describe("public payment and funding rows name the project's own token like the vault totals", () => {
  it("a Solana project token deposit is shown in $TINY, not as its mint (spec/frontend/presentation.md, \"Project tokens have one dollar prefix while native and approved stablecoin tickers have none\")", async () => {
    const host = await render(teeny, teeny.asset);
    expect(vaultTotal(host, "Paid out")).toContain("1,362.52905 $TINY");
    expect(fundedBy(host)).toBe("333,333 $TINY");
  });

  it("an EVM project token deposit is shown in $FLYAI, not as its contract address (spec/frontend/presentation.md, \"Project tokens have one dollar prefix while native and approved stablecoin tickers have none\")", async () => {
    const host = await render(fly, fly.asset);
    expect(fundedBy(host)).toBe("530,000 $FLYAI");
  });

  it("keeps the token address when the registry names no asset or a different one (spec/frontend/projections.md, \"Story: Let anyone fund a project from its public page and see who funded\")", async () => {
    const unnamed = await render(teeny, undefined);
    expect(fundedBy(unnamed)).toBe(`333,333 ${tinyMint}`);
    document.body.replaceChildren();
    const other = await render(teeny, { ...teeny.asset, address: "So11111111111111111111111111111111111111112" });
    expect(fundedBy(other)).toBe(`333,333 ${tinyMint}`);
  });

  it("the cycle archive's payment list names each project's own token (spec/frontend/projections.md, \"Ordinary public payment rows require finalized evidence and a public account\"; spec/frontend/presentation.md, \"Project tokens have one dollar prefix while native and approved stablecoin tickers have none\")", async () => {
    const host = await shown((page) => <CycleArchivePage runtime={page} route={route} />);
    expect(paymentRows(host)).toEqual([
      "Hyperliquid SourceVault Solana November 2026Net208,814.493895$EPYH",
      "Teeny's brainVault Solana November 2026Net1,021.896788$TINY",
      "ElizaVault Solana November 2026Net1.18932USDC",
    ]);
  });

  it("a contributor's profile names the project's own token on a vault payment (spec/frontend/projections.md, \"Ordinary public payment rows require finalized evidence and a public account\"; spec/frontend/presentation.md, \"Project tokens have one dollar prefix while native and approved stablecoin tickers have none\")", async () => {
    const page = runtime();
    const boot = await page.runPromise(bootedRegistry());
    const rows = vaultPayments.payments.slice(1);
    const host = await shown(() => (
      <ProfilePayments cycles={[]} githubId="192162056" direct={{ status: "Empty", value: [] }} vault={{ status: "Current", value: rows }} nameOf={(id) => projectName(boot, id)} assetOf={(id) => projectAsset(boot, id)} nowMs={Date.parse("2026-12-11T09:00:00.000Z")} tier="production" />
    ));
    await page.dispose();
    expect([...host.querySelectorAll<HTMLElement>('[aria-label="Awards and payments"] li')].map((row) => row.textContent ?? "")).toEqual([
      "Hyperliquid SourceVault Solana November 2026Net208,814.493895$EPYH",
      "Teeny's brainVault Solana November 2026Net1,021.896788$TINY",
    ]);
  });
});
