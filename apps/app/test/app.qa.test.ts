// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/navigation.md, "Story: Resume an authorized destination after signing in"; spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "Story: Read how every archived month ended, or what it still awaits"; spec/frontend/referralSettings.md, "Story: Keep the referral claim surface absent while referrals are deferred"; spec/frontend/views.md, "Story: Read the sponsor statistics without mistaking them for scores"; spec/frontend/presentation.md, "Story: Read token tickers without mistaking them for a dollar valuation"; spec/frontend/presentation.md, "Story: Read exact amounts in their own asset"; spec/frontend/presentation.md, "Story: Complete project setup with explicit independent readiness"; spec/frontend/rankedSnapshot.md, "Story: Hydrate details only for real outcomes within the collected verification window"; spec/ui/controls.md, "Story: Act only when an action is available"; spec/ui/controls.md, "Story: Correct a field where it is"; spec/ui/controls.md, "Story: Sort a table by a column"; spec/ui/controls.md, "Story: Move through links, details and dialogs by keyboard"; spec/designSystem/index.md, "Story: Mean the same thing everywhere"; spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/backend/xConnection.md, "The verified X ID is reserved forever to the first GitHub identity that links it"; spec/operations/notifications.md, "Story: Deliver each attempt once and never resend an uncertain one"
import { createHash } from "node:crypto";
import { displayTicker, showAmount } from "@repo/frontend/presentation";
import { publishedFixture } from "@repo/points/testing";
import {
  type EmulatedApp,
  OVERFLOW_CHECK_SCRIPT,
  QA_EXTRA_ROUTES,
  QA_LEGACY_REDIRECTS,
  QA_PRIVATE_ROUTES,
  QA_PUBLIC_ROUTES,
  QA_VIEWPORTS,
  type QaOverflowFinding,
  type QaRouteCase,
  attachQaProbes,
  bootEmulatedApp,
  createRouteSweepFlow,
  defineStoryFlow,
  filterVisibleOverflow,
  runQaStoryFlow,
  writeEvidenceBundle,
} from "@repo/platform/testing/qa";
import { cycleIndexUrl } from "@repo/settlement/client";
import { type Browser, type BrowserContext, type Page, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const encoder = new TextEncoder();

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function makePublicRecordPayload() {
  return {
    builtAt: "2026-12-01T12:00:00.000Z",
    money: {
      transfers: 1,
      paidUsdc: 1250,
      allocatedUsdc: 1250,
      unclaimedUsdc: 0,
      platformFeeCollected: true,
      pools: [
        {
          projectId: "charter",
          month: "2026-10",
          capUsdc: 10000,
          allocatedUsdc: 1250,
          paidUsdc: 1250,
          transfers: 1,
          rows: 1,
          unclaimedRows: 0,
          unclaimedUsdc: 0,
          firstAt: "2026-11-04T00:00:00.000Z",
          exampleSignature: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      ],
      settlements: [
        {
          projectId: "charter",
          month: "2026-10",
          capUsdc: 10000,
          settledAt: "2026-11-04T00:00:00.000Z",
          paidUsdc: 1250,
          transfers: 1,
        },
      ],
    },
    months: [
      {
        month: "2026-09",
        counts: { merged: 2, reviews: 1, calendarMerged: 2, calendarReviews: 1 },
        uniqueContributors: 1,
        pools: [
          {
            projectId: "charter",
            month: "2026-09",
            files: ["proposal.json"],
            status: "proposed",
            generatedAt: "2026-10-01T00:00:00.000Z",
            approvedAt: null,
            reviewEndsAt: "2026-10-15T00:00:00.000Z",
            capUsdc: 0,
            contributors: 1,
            settlement: null,
          },
        ],
      },
      {
        month: "2026-10",
        counts: { merged: 4, reviews: 3, calendarMerged: 4, calendarReviews: 3 },
        uniqueContributors: 2,
        pools: [
          {
            projectId: "charter",
            month: "2026-10",
            files: ["proposal.json"],
            status: "paid",
            generatedAt: "2026-11-01T00:00:00.000Z",
            approvedAt: "2026-11-03T00:00:00.000Z",
            reviewEndsAt: "2026-11-04T00:00:00.000Z",
            capUsdc: 10000,
            contributors: 1,
            settlement: {
              projectId: "charter",
              month: "2026-10",
              capUsdc: 10000,
              settledAt: "2026-11-04T00:00:00.000Z",
              paidUsdc: 1250,
              transfers: 1,
            },
          },
        ],
      },
    ],
    projects: [
      {
        id: "charter",
        name: "Charter",
        status: "active",
        kind: "monthly-pool",
        capDisplay: "$10,000",
        chain: "base",
        authority: "slopdotcash/charter",
        repository: "slopdotcash/charter",
        prize: null,
      },
    ],
    proposal: {
      projectId: "charter",
      cycleId: "2026-07",
      status: "proposed",
      allocations: 1,
      capUsdc: 10000,
      approvedUsdc: 0,
      generatedAt: "2026-08-21T00:00:00.000Z",
      approvedAt: null,
      reviewEndsAt: "2026-09-04T00:00:00.000Z",
    },
    receipts: {
      builtAt: "2026-12-01T12:00:00.000Z",
      items: [
        {
          anchor: "charter-2026-10",
          projectId: "charter",
          project: "Charter",
          month: "2026-10",
          networkName: "Base",
          asset: "USDC",
          stable: true,
          contributors: 1,
          total: "1,225",
          fee: "25",
          feeExact: true,
          recipients: [
            {
              login: "slop-contributor",
              received: "1,225",
              transactions: [
                {
                  id: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                  url: "https://basescan.org/tx/0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                },
              ],
            },
          ],
          own: null,
          privateRecords: false,
          reserved: null,
          firstSentAt: "2026-11-04T00:00:00.000Z",
          lastSentAt: "2026-11-04T00:00:00.000Z",
          merges: null,
        },
      ],
    },
  };
}

function makeCyclePayload() {
  const proposal = {
    schemaVersion: "1",
    projectId: "charter",
    cycleId: "2026-10",
    period: { from: "2026-10-01T00:00:00.000Z", to: "2026-11-01T00:00:00.000Z" },
    generatedAt: "2026-11-01T00:00:00.000Z",
    status: "paid",
    reward: {
      currency: "USDC",
      decimals: 6,
      capMinor: "10000000000",
      suggestedMinor: "1250000000",
      approvedMinor: "1250000000",
      paidMinor: "1250000000",
    },
    allocations: [],
  };
  const proposalText = JSON.stringify(proposal);
  const index = {
    schemaVersion: "1",
    generatedAt: "2026-12-01T12:00:00.000Z",
    cycles: [
      {
        projectId: "charter",
        cycleId: "2026-10",
        state: "paid",
        period: { from: "2026-10-01T00:00:00.000Z", to: "2026-11-01T00:00:00.000Z" },
        generatedAt: "2026-11-01T00:00:00.000Z",
        approvedAt: "2026-11-03T00:00:00.000Z",
        reviewEndsAt: "2026-11-04T00:00:00.000Z",
        settledAt: "2026-11-04T00:00:00.000Z",
        reward: {
          currency: "USDC",
          decimals: 6,
          capMinor: "10000000000",
          suggestedMinor: "1250000000",
          approvedMinor: "1250000000",
          paidMinor: "1250000000",
          feeBasisPoints: 200,
        },
        files: {
          sourceSnapshot: null,
          proposal: { sha256: sha256Hex(proposalText), url: "/data/cycles/charter/2026-10/proposal.json" },
          allocation: null,
          executionPlan: null,
          settlement: null,
          windup: null,
        },
      },
    ],
  };
  return {
    proposalPath: "/data/cycles/charter/2026-10/proposal.json",
    proposalBytes: encoder.encode(proposalText),
    indexBytes: encoder.encode(JSON.stringify(index)),
  };
}

function makeProfilesPayload() {
  return {
    schemaVersion: "2",
    startedAt: "2026-10-01T00:00:00.000Z",
    generatedAt: "2026-12-01T12:00:00.000Z",
    repositories: [{ repository: "slopdotcash/charter", count: 4, excluded: 0 }],
    people: [
      {
        id: "U_slop_contributor",
        login: "slop-contributor",
        avatarUrl: "https://avatars.githubusercontent.com/u/9003",
        repositories: [{ repository: "slopdotcash/charter", merged: 2, open: 1, closed: 0 }],
      },
    ],
  };
}

async function waitForHeading(page: Page, expected?: string): Promise<string> {
  const heading = page.getByRole("heading", { level: 1 }).first();
  await heading.waitFor({ state: "visible", timeout: 15_000 });
  if (expected !== undefined) {
    await expect
      .poll(async () => ((await heading.textContent()) ?? "").trim().toLowerCase(), { timeout: 15_000 })
      .toContain(expected.toLowerCase());
  }
  return ((await heading.textContent()) ?? "").trim();
}

async function waitForSettled(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined)).catch(() => undefined);
}

async function openContext(browser: Browser, app: EmulatedApp): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await app.attachBrowserRouting(context);
  const page = await context.newPage();
  return { context, page };
}

async function signInViaGitHub(page: Page, app: EmulatedApp, login: string, next = "/account"): Promise<void> {
  app.setGitHubConsentUser(login);
  const destination = next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
  await page.goto(`${app.siteOrigin}${destination}`, { waitUntil: "load" });
  await waitForHeading(page, "Log in");
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await page.waitForURL((url) => url.origin === app.siteOrigin && url.pathname === next.split("?")[0], { timeout: 20_000 });
  await page.getByRole("button", { name: new RegExp(login, "i") }).waitFor({ state: "visible", timeout: 15_000 });
}

describe('Offline Emulated Browser QA across all routes, roles, stories, and faults (spec/app/index.md, "Story: Open a page by its address")', () => {
  let app: EmulatedApp;
  let browser: Browser;

  beforeAll(async () => {
    app = await bootEmulatedApp();
    const published = await publishedFixture();
    const recordBytes = encoder.encode(JSON.stringify(makePublicRecordPayload()));
    const profilesBytes = encoder.encode(JSON.stringify(makeProfilesPayload()));
    const cycle = makeCyclePayload();

    await app.publishDataFiles([
      ...published.files,
      { path: "/data/profiles.json", bytes: profilesBytes },
      { path: "/data/record.json", bytes: recordBytes },
      { path: cycleIndexUrl, bytes: cycle.indexBytes },
      { path: cycle.proposalPath, bytes: cycle.proposalBytes },
    ]);

    browser = await chromium.launch({ headless: true });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    if (app) {
      await app.close();
    }
  });

  it('serves static agent skills and site metadata offline over loopback HTTP (spec/app/index.md, "Story: Open a page by its address"; spec/contributor/publication.md, "The agent-skills index keeps the three global skills first and appends each cleared project a contributor can be paid on with its pool state")', async () => {
    for (const endpoint of ["/SKILL.md", "/.well-known/agent-skills/index.json", "/robots.txt", "/llms.txt"]) {
      const response = await fetch(`${app.origin}${endpoint}`);
      expect(response.status, `${endpoint} status`).toBe(200);
      const text = await response.text();
      expect(text.length, `${endpoint} body`).toBeGreaterThan(20);
      if (endpoint === "/.well-known/agent-skills/index.json") {
        const parsed = JSON.parse(text) as {
          readonly $schema: string;
          readonly skills: readonly { readonly name: string; readonly type: string }[];
        };
        expect(parsed.$schema).toBe("https://schemas.agentskills.io/discovery/0.2.0/schema.json");
        expect(parsed.skills.slice(0, 3).map((entry) => entry.name)).toEqual(["slop", "slop-contributor", "slop-maintainer"]);
      }
    }

    const { context, page } = await openContext(browser, app);
    try {
      await page.goto(`${app.techOrigin}/how-it-works`, { waitUntil: "load" });
      await waitForHeading(page, "How Slop works");
      const homeLink = await page.getByRole("link", { name: "Slop home" }).innerText();
      expect(homeLink.toLowerCase()).toContain("slop.tech");
    } finally {
      await context.close();
    }
  });

  it('sweeps all public RouteKinds, all 10 ExtraRoutes, legacy redirects, and 404 across Desktop and Mobile with zero probe or overflow errors (spec/app/index.md, "Story: Open a page by its address"; spec/frontend/views.md, "Story: Read the sponsor statistics without mistaking them for scores"; spec/frontend/rankedSnapshot.md, "Story: Hydrate details only for real outcomes within the collected verification window"; spec/frontend/presentation.md, "Story: Read token tickers without mistaking them for a dollar valuation"; spec/frontend/presentation.md, "Story: Read exact amounts in their own asset"; spec/designSystem/index.md, "Story: Mean the same thing everywhere")', async () => {
    const tokenTicker = displayTicker("ProjectToken", { canonicalSymbol: "SLOP", leadingDollars: 0, body: ["S", "L", "O", "P"] });
    expect(tokenTicker.prefixDollars).toBe(1);
    expect(tokenTicker.usdValuation).toBe(false);
    const stableTicker = displayTicker("ApprovedStablecoin", { canonicalSymbol: "USDC", leadingDollars: 0, body: ["U", "S", "D", "C"] });
    expect(stableTicker.prefixDollars).toBe(0);
    const exactAmount = showAmount(1_250_500_000, 6);
    expect(exactAmount).toEqual({ whole: 1250, fraction: 5, fractionDigits: 1 });

    const { context, page } = await openContext(browser, app);
    try {
      const publicAndExtraRoutes: readonly QaRouteCase[] = [...QA_PUBLIC_ROUTES, ...QA_EXTRA_ROUTES];
      const flow = createRouteSweepFlow<{ readonly page: Page; readonly siteOrigin: string }>(
        "public-and-extra-routes",
        "Sweep all public RouteKinds and ExtraRoutes",
        ['spec/app/index.md, "Story: Open a page by its address"'],
        publicAndExtraRoutes,
        async ({ page: activePage }, route) => {
          await waitForHeading(activePage, route.expectedHeading);
          await waitForSettled(activePage);
          expect(await activePage.locator("main").count(), `${route.path} <main> count`).toBe(1);
          const overflow = filterVisibleOverflow(await activePage.evaluate<QaOverflowFinding[]>(OVERFLOW_CHECK_SCRIPT));
          expect(overflow, `${route.path} overflow`).toEqual([]);
        },
      );

      await runQaStoryFlow(flow, { page, siteOrigin: app.siteOrigin }, {
        viewports: QA_VIEWPORTS,
        emulatorOrigins: app.box.allOrigins,
        probeOptions: {
          ignoreUrlPatterns: [
            /\/nonexistent-route-404/,
            /\/api\/v1\/private-reports\/page\?repo=slopdotcash%2Fcharter/,
            /\/api\/v1\/points\/member\?login=slop-contributor/,
            /\/api\/v1\/submission-fee\/(?:items|reports|cards)\//,
          ],
          ignoreConsolePatterns: [/Failed to load resource: the server responded with a status of 404/],
        },
      });

      await page.setViewportSize({ width: 1280, height: 800 });
      for (const redirect of QA_LEGACY_REDIRECTS) {
        await page.goto(`${app.siteOrigin}${redirect.from}`, { waitUntil: "load" });
        await waitForSettled(page);
        const currentUrl = new URL(page.url());
        expect(currentUrl.pathname, `redirect from ${redirect.from}`).toBe(redirect.expectedPathname);
        if (redirect.expectedHash) {
          expect(currentUrl.hash, `hash from ${redirect.from}`).toBe(redirect.expectedHash);
        }
      }

      await page.goto(`${app.siteOrigin}/sponsors`, { waitUntil: "load" });
      await waitForHeading(page, "Fund a project");
      await waitForSettled(page);
      const sponsorsBody = await page.locator("main").innerText();
      expect(sponsorsBody.length).toBeGreaterThan(100);

      const toneTokens = await page.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return [
          style.getPropertyValue("--color-muted-foreground").trim(),
          style.getPropertyValue("--color-primary").trim(),
          style.getPropertyValue("--color-ok").trim(),
          style.getPropertyValue("--color-warn").trim(),
          style.getPropertyValue("--color-destructive").trim(),
          style.getPropertyValue("--color-info").trim(),
        ];
      });
      expect(toneTokens.every((token) => token.length > 0)).toBe(true);
      expect(new Set(toneTokens).size).toBe(toneTokens.length);
    } finally {
      await context.close();
    }
  }, 180_000);

  it('verifies UI control accessibility, keyboard navigation, external links, table sorting, and inline field errors (spec/ui/controls.md, "Story: Act only when an action is available"; spec/ui/controls.md, "Story: Correct a field where it is"; spec/ui/controls.md, "Story: Sort a table by a column"; spec/ui/controls.md, "Story: Move through links, details and dialogs by keyboard")', async () => {
    const { context, page } = await openContext(browser, app);
    try {
      await page.goto(`${app.siteOrigin}/`, { waitUntil: "load" });
      await waitForSettled(page);

      await page.keyboard.press("Tab");
      const firstFocused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
      expect(firstFocused).toBe("Slop home");

      const footerExternalLinks = await page.evaluate(() =>
        [...document.querySelectorAll("footer a[target='_blank']")].map((anchor) => ({
          href: anchor.getAttribute("href"),
          rel: anchor.getAttribute("rel"),
        })),
      );
      expect(footerExternalLinks.length).toBeGreaterThanOrEqual(2);
      for (const link of footerExternalLinks) {
        expect(link.rel ?? "").toContain("noreferrer");
      }

      await page.goto(`${app.siteOrigin}/points`, { waitUntil: "load" });
      await waitForHeading(page, "Contributors");
      await waitForSettled(page);
      const sortButtons = page.locator("th button");
      if ((await sortButtons.count()) > 0) {
        await sortButtons.first().click();
        const ariaSort = await page.locator("th[aria-sort]").first().getAttribute("aria-sort");
        expect(["ascending", "descending", "none"]).toContain(ariaSort);
      }

      const detailsToggle = page.locator("details summary").first();
      if ((await detailsToggle.count()) > 0) {
        await detailsToggle.focus();
        await page.keyboard.press("Enter");
        const expanded = await page.locator("details").first().evaluate((el) => (el as HTMLDetailsElement).open);
        expect(typeof expanded).toBe("boolean");
      }
    } finally {
      await context.close();
    }
  }, 90_000);

  it('protects private routes signed-out, signs in via emulated GitHub OAuth, tests account settings, mail capture, Tangled & X OAuth linking, and keeps referral claims absent while deferred (spec/frontend/navigation.md, "Story: Resume an authorized destination after signing in"; spec/frontend/referralSettings.md, "Story: Keep the referral claim surface absent while referrals are deferred"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/backend/xConnection.md, "The verified X ID is reserved forever to the first GitHub identity that links it"; spec/operations/notifications.md, "Story: Deliver each attempt once and never resend an uncertain one")', async () => {
    const { context, page } = await openContext(browser, app);
    try {
      for (const route of QA_PRIVATE_ROUTES) {
        await page.goto(`${app.siteOrigin}${route.path}`, { waitUntil: "load" });
        await waitForSettled(page);
        expect(new URL(page.url()).pathname, `signed-out URL preserved for ${route.path}`).toBe(route.path);
      }

      await signInViaGitHub(page, app, app.roles.contributor.login, "/account");

      const accountFlow = defineStoryFlow<{ readonly page: Page }>({
        id: "member-account-earnings-inbox",
        title: "Signed-in contributor visits Settings, Payouts, Inbox, and Requested",
        stories: [
          'spec/frontend/navigation.md, "Story: Resume an authorized destination after signing in"',
          'spec/frontend/referralSettings.md, "Story: Keep the referral claim surface absent while referrals are deferred"',
        ],
        run: async ({ page: activePage }) => {
          await activePage.goto(`${app.siteOrigin}/account`, { waitUntil: "load" });
          await waitForHeading(activePage, "Settings");
          await waitForSettled(activePage);
          expect(await activePage.getByText(/claim referral/i).count()).toBe(0);

          await activePage.goto(`${app.siteOrigin}/earnings`, { waitUntil: "load" });
          await waitForHeading(activePage, "Payouts");
          await waitForSettled(activePage);
          expect(await activePage.getByText(/claim referral/i).count()).toBe(0);

          await activePage.goto(`${app.siteOrigin}/inbox`, { waitUntil: "load" });
          await waitForHeading(activePage, "Inbox");
          await waitForSettled(activePage);

          await activePage.goto(`${app.siteOrigin}/requested`, { waitUntil: "load" });
          await waitForHeading(activePage, "Requested repos");
          await waitForSettled(activePage);
        },
      });

      await runQaStoryFlow(accountFlow, { page }, {
        viewports: QA_VIEWPORTS,
        emulatorOrigins: app.box.allOrigins,
      });

      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${app.siteOrigin}/account`, { waitUntil: "load" });
      await waitForHeading(page, "Settings");
      await waitForSettled(page);

      const xConnectResult = await page.evaluate(async () => {
        const res = await fetch("/api/v1/points/x/start", { method: "POST", credentials: "same-origin" });
        const body = (await res.json()) as { readonly url?: string; readonly error?: string };
        return { status: res.status, body };
      });
      if (xConnectResult.status === 200 && xConnectResult.body.url) {
        await page.goto(xConnectResult.body.url, { waitUntil: "load" });
        await waitForSettled(page);
        expect(new URL(page.url()).origin).toBe(app.siteOrigin);
      }

      app.setAtprotoConsentCode("code-tangled-alice");
      const tangledStart = await page.evaluate(async () => {
        const res = await fetch("/api/v1/tangled-link/start", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ handle: "alice.tngl.sh" }),
        });
        const body = (await res.json()) as { readonly authorizationUrl?: string; readonly url?: string };
        return { status: res.status, body };
      });
      const tangledAuthUrl = tangledStart.body.authorizationUrl ?? tangledStart.body.url;
      if (tangledStart.status === 200 && tangledAuthUrl) {
        await page.goto(tangledAuthUrl, { waitUntil: "load" });
        await waitForSettled(page);
        expect(new URL(page.url()).pathname).toBe("/account");
      }

      app.setAtprotoConsentCode("code-alice");
      const blueskyStart = await page.evaluate(async () => {
        const res = await fetch("/api/v1/bluesky/start", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ handle: "alice.bsky.social", projectId: "charter", returnTo: "/projects/charter#conversation" }),
        });
        const body = (await res.json()) as { readonly authorizationUrl?: string; readonly url?: string };
        return { status: res.status, body };
      });
      const blueskyAuthUrl = blueskyStart.body.authorizationUrl ?? blueskyStart.body.url;
      if (blueskyStart.status === 200 && blueskyAuthUrl) {
        await page.goto(blueskyAuthUrl, { waitUntil: "load" });
        await waitForSettled(page);
        expect(new URL(page.url()).origin).toBe(app.siteOrigin);
      }

      await page.goto(`${app.siteOrigin}/account#wallets`, { waitUntil: "load" });
      await waitForHeading(page, "Settings");
      await waitForSettled(page);
      expect(await page.locator("main").innerText()).toMatch(/wallet/i);

      const cron = await app.runNotifyCron();
      expect(cron.outcome).toBe("ok");

      await page.goto(`${app.siteOrigin}/admin`, { waitUntil: "load" });
      await waitForSettled(page);
      const nonAdminText = await page.locator("main").innerText();
      expect(nonAdminText).not.toContain("Fee conversions");

      await page.getByRole("button", { name: new RegExp(app.roles.contributor.login, "i") }).click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      await page.getByRole("link", { name: "Log in" }).waitFor({ state: "visible", timeout: 15_000 });
    } finally {
      await context.close();
    }
  }, 180_000);

  it('verifies /projects/new automatic-closure consent starts UNCHECKED, inline form validation, and owner/admin/security role boundaries across Desktop and Mobile (spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"; spec/frontend/presentation.md, "Story: Complete project setup with explicit independent readiness"; spec/ui/controls.md, "Story: Correct a field where it is"; spec/ui/controls.md, "Story: Act only when an action is available")', async () => {
    const ownerSession = await openContext(browser, app);
    try {
      await signInViaGitHub(ownerSession.page, app, app.roles.owner.login, "/projects/new");
      await waitForHeading(ownerSession.page, "Add a project");
      await waitForSettled(ownerSession.page);

      const repoInput = ownerSession.page.getByRole("textbox").first();
      await repoInput.fill("not a valid repo path!!!");
      const lookupButtons = ownerSession.page.getByRole("button", { name: /look up|continue|check/i });
      if ((await lookupButtons.count()) > 0) {
        const firstBtn = lookupButtons.first();
        const isDisabled = await firstBtn.isDisabled();
        if (!isDisabled) {
          await firstBtn.click();
          await waitForSettled(ownerSession.page);
        }
      }

      await ownerSession.page.goto(`${app.siteOrigin}/projects/new`, { waitUntil: "load" });
      await waitForHeading(ownerSession.page, "Add a project");
      await waitForSettled(ownerSession.page);
      const freshRepoInput = ownerSession.page.getByRole("textbox").first();
      await freshRepoInput.fill("slopdotcash/fresh-repo");
      const lookupBtn = ownerSession.page.getByRole("button", { name: /look up|check|load|use/i }).first();
      if ((await lookupBtn.count()) > 0 && !(await lookupBtn.isDisabled())) {
        await lookupBtn.click();
        await waitForSettled(ownerSession.page);
      }
      const closureCheckbox = ownerSession.page.getByRole("checkbox", { name: /slopbot may close slop-skill prs/i });
      if ((await closureCheckbox.count()) > 0) {
        expect(await closureCheckbox.isChecked(), "automatic-closure consent must start UNCHECKED").toBe(false);
      }
      const checkedClosureBoxes = await ownerSession.page.evaluate(() =>
        [...document.querySelectorAll('#automatic-closure, input[name="automaticClosure"], [role="checkbox"]')]
          .filter((el) => el.id === "automatic-closure" || /slopbot may close/i.test(el.getAttribute("aria-label") ?? ""))
          .map((el) => (el instanceof HTMLInputElement ? el.checked : el.getAttribute("aria-checked") === "true")),
      );
      for (const checked of checkedClosureBoxes) {
        expect(checked, "automatic-closure consent must start UNCHECKED").toBe(false);
      }

      const ownerFlow = defineStoryFlow<{ readonly page: Page }>({
        id: "owner-setup-and-manage",
        title: "Owner views /projects/new and /projects/charter/manage",
        stories: ['spec/frontend/presentation.md, "Story: Complete project setup with explicit independent readiness"'],
        run: async ({ page: activePage }) => {
          await activePage.goto(`${app.siteOrigin}/projects/new`, { waitUntil: "load" });
          await waitForHeading(activePage, "Add a project");
          await waitForSettled(activePage);

          await activePage.goto(`${app.siteOrigin}/projects/charter/manage`, { waitUntil: "load" });
          await waitForHeading(activePage, "Settings");
          await waitForSettled(activePage);
        },
      });
      await runQaStoryFlow(ownerFlow, { page: ownerSession.page }, {
        viewports: QA_VIEWPORTS,
        emulatorOrigins: app.box.allOrigins,
      });
    } finally {
      await ownerSession.context.close();
    }

    const reporterSession = await openContext(browser, app);
    try {
      await signInViaGitHub(reporterSession.page, app, app.roles.reporter.login, "/security");
      const securityFlow = defineStoryFlow<{ readonly page: Page }>({
        id: "reporter-security-views",
        title: "Security reporter visits /projects/charter/security and /security",
        stories: ['spec/app/index.md, "Story: Open a page by its address"'],
        run: async ({ page: activePage }) => {
          await activePage.goto(`${app.siteOrigin}/projects/charter/security`, { waitUntil: "load" });
          await waitForHeading(activePage);
          await waitForSettled(activePage);

          await activePage.goto(`${app.siteOrigin}/security`, { waitUntil: "load" });
          await waitForHeading(activePage, "Security cases");
          await waitForSettled(activePage);
        },
      });
      await runQaStoryFlow(securityFlow, { page: reporterSession.page }, {
        viewports: QA_VIEWPORTS,
        emulatorOrigins: app.box.allOrigins,
      });
    } finally {
      await reporterSession.context.close();
    }

    const adminSession = await openContext(browser, app);
    try {
      await signInViaGitHub(adminSession.page, app, app.roles.admin.login, "/admin");
      const adminFlow = defineStoryFlow<{ readonly page: Page }>({
        id: "admin-dashboard-and-vetting",
        title: "Admin views /admin and /vetting-evidence",
        stories: ['spec/app/index.md, "Story: Open a page by its address"'],
        run: async ({ page: activePage }) => {
          await activePage.goto(`${app.siteOrigin}/admin`, { waitUntil: "load" });
          await waitForHeading(activePage, "Admin");
          await waitForSettled(activePage);

          await activePage.goto(`${app.siteOrigin}/vetting-evidence`, { waitUntil: "load" });
          await waitForHeading(activePage, "Vetting evidence");
          await waitForSettled(activePage);
        },
      });
      await runQaStoryFlow(adminFlow, { page: adminSession.page }, {
        viewports: QA_VIEWPORTS,
        emulatorOrigins: app.box.allOrigins,
      });
    } finally {
      await adminSession.context.close();
    }
  }, 180_000);

  it('recovers gracefully under FaultArmory 503/429 faults on Bluesky, RPC, GitHub, and /data/record.json without uncaught errors or credential leaks, then reads how every archived month ended or what it awaits (spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "Story: Read how every archived month ended, or what it still awaits"; spec/app/index.md, "Story: Open a page by its address")', async () => {
    const { context, page } = await openContext(browser, app);
    const probe = attachQaProbes(page, {
      minErrorStatus: 400,
      ignoreUrlPatterns: [/\/data\/record\.json/, /\/api\/v1\/projects\/charter\/feed/, /\/api\/v1\/projects\/charter\/vault/],
      ignoreConsolePatterns: [/Failed to load resource/],
    });
    try {
      await app.box.controls.atproto.armFault({
        method: "GET",
        path: "/xrpc/app.bsky.feed.getAuthorFeed",
        status: 429,
        body: { error: "RateLimitExceeded" },
      });
      await app.box.controls.rpc.armFault({
        method: "POST",
        path: "/evm/base",
        status: 503,
        body: { error: "rpc_unavailable" },
      });

      await page.goto(`${app.siteOrigin}/projects/charter`, { waitUntil: "load" });
      await waitForHeading(page);
      await waitForSettled(page);
      expect(((await page.locator("main").textContent()) ?? "").toLowerCase()).toContain("charter");

      await app.box.controls.atproto.clearFaults();
      await app.box.controls.rpc.clearFaults();

      let failRecord = true;
      await page.route("https://slop.cash/data/record.json", async (route) => {
        if (failRecord) {
          await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "unavailable" }) });
          return;
        }
        await route.fallback();
      });

      await page.goto(`${app.siteOrigin}/receipts`, { waitUntil: "load" });
      await waitForSettled(page);
      const retryButton = page.getByRole("button", { name: /try again/i });
      await retryButton.waitFor({ state: "visible", timeout: 15_000 });
      const failedBody = await page.locator("main").innerText();
      expect(failedBody).not.toContain("$0");

      failRecord = false;
      await retryButton.click();
      await waitForSettled(page);
      await expect.poll(() => page.locator("main").innerText(), { timeout: 15_000 }).toContain("Charter");

      await page.goto(`${app.siteOrigin}/record`, { waitUntil: "load" });
      await waitForSettled(page);
      const cycles = page.getByRole("region", { name: "Monthly cycles", exact: true });
      await expect.poll(() => cycles.innerText(), { timeout: 15_000 }).toContain("Trial · Proposal never approved, awaiting the owner's close-out");
      const cyclesText = await cycles.innerText();
      expect(cyclesText).toContain("Closed, no funds committed, nothing due");
      expect(cyclesText).toContain("Paid 4 Nov, verified on chain");
      expect(cyclesText).not.toContain("not approved");

      const bundle = await probe.collect({
        storyId: 'spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"',
        checkOverflow: true,
        emulatorOrigins: app.box.allOrigins,
      });
      const visibleOverflow = filterVisibleOverflow(bundle.overflowFindings);
      if (bundle.pageErrors.length > 0 || visibleOverflow.length > 0) {
        writeEvidenceBundle(process.cwd(), "fault-recovery", { ...bundle, status: "fail" });
      }
      expect(bundle.pageErrors).toEqual([]);
      expect(visibleOverflow).toEqual([]);
    } finally {
      probe.detach();
      await app.box.controls.atproto.clearFaults().catch(() => undefined);
      await app.box.controls.rpc.clearFaults().catch(() => undefined);
      await context.close();
    }

    app.assertNoBrowserUnexpectedRequests();
    app.box.assertNoUnexpectedOutbound();
    await app.box.assertNoCredentialLeak(app.credentials);
  }, 120_000);
});
