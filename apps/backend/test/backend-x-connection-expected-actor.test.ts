// spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/accounts.md, "Confirmed closure ends every session, hides the membership, disconnects X and withdraws both email consents"; spec/backend/accounts.md, "The X flow is started by a live session and committed only while that session lives"; spec/backend/xConnection.md, "A start replaces the member's earlier flows and binds the originating session"; spec/backend/walletSignIn.md, "A wallet session reaches only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out and the wallet sign-in switch"
import { createHash } from "node:crypto";
import { Context, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { afterAll, beforeAll, expect, test } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outbound } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { Execution } from "@repo/platform/worker";
import { AccountRoutes, accountSettings } from "../src/accounts/routes/index.vibe";
import { CallerLive } from "../src/caller/live.vibe";
import { sessionCookie } from "../src/session.vibe";

const origin = "http://localhost:8789";
const verifiedAt = "2026-11-01T00:00:00.000Z";
const memory = openMemoryD1(readMigrations());
const db = memory.database;

const services = Layer.provideMerge(
  Layer.mergeAll(
    CallerLive,
    accountSettings({
      SLOP_ENVIRONMENT: "local",
      PAYMENTS_ALLOWED_ORIGIN: origin,
      TRACE_AUTH_SECRET: "x-connection-expected-actor-secret-0123456789",
      X_CLIENT_ID: "x-client-id",
      X_CLIENT_SECRET: "x-client-secret",
      SLOP_IDENTITY: { fetch: () => Promise.reject(new Error("unused identity fetcher")) },
    }),
  ),
  Layer.mergeAll(d1(db), webCrypto, outbound, rolesFrom({ ADMIN_GITHUB_IDS: "7", PROJECT_MODERATOR_GITHUB_IDS: "" })),
);
const routes = AccountRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>;
const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });
const execution = Context.make(Execution, { context: { waitUntil: () => undefined } });

const githubToken = (githubId: string) => `gh_x_${githubId}_`.padEnd(48, "x");
const walletToken = (githubId: string) => `ws_x_${githubId}_`.padEnd(48, "y");
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

let clientSeq = 0;

interface AskedOptions {
  readonly method?: "GET" | "POST";
  readonly cookieToken?: string;
  readonly expected?: string;
  readonly body?: unknown;
}

async function ask(path: string, options: AskedOptions = {}) {
  clientSeq += 1;
  const method = options.method ?? (options.body === undefined ? "GET" : "POST");
  const headers: Record<string, string> = {
    origin,
    "cf-connecting-ip": `198.51.100.${clientSeq}`,
  };
  if (options.cookieToken !== undefined) headers.cookie = `${sessionCookie}=${options.cookieToken}`;
  if (options.expected !== undefined) headers["x-slop-expected-github-id"] = options.expected;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const response = await web.handler(
    new Request(`${origin}/api/v1/points/x/${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
    execution,
  );
  const raw: unknown = await response.json();
  const parsed = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    status: response.status,
    body: parsed,
    error: typeof parsed.error === "string" ? parsed.error : null,
    setCookie: response.headers.get("set-cookie"),
  };
}

async function countRows(table: "points_x_flows" | "points_x_links", actorId: string) {
  const result = await db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE actor_id = ?`).bind(actorId).all();
  const row = result.results[0] as { readonly count?: number } | undefined;
  return Number(row?.count ?? 0);
}

async function linkVisibility(actorId: string) {
  const result = await db.prepare("SELECT public FROM points_x_links WHERE actor_id = ?").bind(actorId).all();
  const row = result.results[0] as { readonly public?: number } | undefined;
  return row?.public === undefined ? null : Number(row.public);
}

beforeAll(async () => {
  const sessionExpiresAt = new Date(Date.now() + 3_600_000).toISOString();
  for (const githubId of ["401", "402", "403"]) {
    await db
      .prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)")
      .bind(`actor-${githubId}`, githubId, `member-${githubId}`, verifiedAt)
      .run();
    await db
      .prepare("INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, ?)")
      .bind(hashOf(githubToken(githubId)), `actor-${githubId}`, sessionExpiresAt)
      .run();
  }
  await db.prepare("UPDATE points_members SET closed_at = ?, public = 0 WHERE actor_id = 'actor-403'").bind("2026-11-02T00:00:00.000Z").run();
  await db
    .prepare("INSERT INTO wallet_sessions (token_hash, actor_id, address, challenge_id, expires_at) VALUES (?, 'actor-401', '0x0000000000000000000000000000000000000401', '00000000000000000000000000000401', ?)")
    .bind(hashOf(walletToken("401")), sessionExpiresAt)
    .run();
  await db.prepare("INSERT INTO points_x_claims (x_id, actor_id, claimed_at) VALUES ('900401', 'actor-401', ?)").bind(verifiedAt).run();
  await db
    .prepare("INSERT INTO points_x_links (actor_id, x_id, username, verified_at, public) VALUES ('actor-401', '900401', 'alice_x', ?, 0)")
    .bind(verifiedAt)
    .run();
});

afterAll(() => {
  memory.close();
});

test('X connection status read narrows GitHub sessions with x-slop-expected-github-id and refuses wallet or closed-member sessions (spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/accounts.md, "Confirmed closure ends every session, hides the membership, disconnects X and withdraws both email consents")', async () => {
  const signedOut = await ask("me", { expected: "401" });
  const walletOnly = await ask("me", { cookieToken: walletToken("401"), expected: "401" });
  const closedMember = await ask("me", { cookieToken: githubToken("403"), expected: "403" });
  const malformedLeadingZero = await ask("me", { cookieToken: githubToken("401"), expected: "0401" });
  const malformedEmpty = await ask("me", { cookieToken: githubToken("401"), expected: "" });
  const mismatched = await ask("me", { cookieToken: githubToken("401"), expected: "402" });
  const matching = await ask("me", { cookieToken: githubToken("401"), expected: "401" });
  const unnarrowed = await ask("me", { cookieToken: githubToken("401") });

  expect([signedOut.status, signedOut.error]).toEqual([401, "not_signed_in"]);
  expect([walletOnly.status, walletOnly.error]).toEqual([401, "not_signed_in"]);
  expect([closedMember.status, closedMember.error]).toEqual([401, "not_signed_in"]);
  expect([malformedLeadingZero.status, malformedLeadingZero.error]).toEqual([400, "invalid_expected_actor"]);
  expect([malformedEmpty.status, malformedEmpty.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatched.status, mismatched.error]).toEqual([403, "actor_changed"]);
  expect([matching.status, matching.body]).toEqual([
    200,
    { configured: true, account: { id: "900401", username: "alice_x", verifiedAt, public: 0 } },
  ]);
  expect(unnarrowed.body).toEqual(matching.body);
});

test(`X connection start, visibility, and disconnect writes refuse malformed or mismatched expected actors without mutating flows or links (spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/accounts.md, "The X flow is started by a live session and committed only while that session lives"; spec/backend/xConnection.md, "A start replaces the member's earlier flows and binds the originating session")`, async () => {
  const walletStart = await ask("start", { cookieToken: walletToken("401"), expected: "401", body: { public: true } });
  const malformedStart = await ask("start", { cookieToken: githubToken("401"), expected: "abc", body: { public: true } });
  const mismatchedStart = await ask("start", { cookieToken: githubToken("401"), expected: "402", body: { public: true } });
  const flowsAfterRefusedStarts = await countRows("points_x_flows", "actor-401");

  const malformedVisibility = await ask("visibility", { cookieToken: githubToken("401"), expected: "0401", body: { public: true } });
  const mismatchedVisibility = await ask("visibility", { cookieToken: githubToken("401"), expected: "402", body: { public: true } });
  const visibilityAfterRefused = await linkVisibility("actor-401");

  const malformedDisconnect = await ask("disconnect", { cookieToken: githubToken("401"), expected: "0401", body: {} });
  const mismatchedDisconnect = await ask("disconnect", { cookieToken: githubToken("401"), expected: "402", body: {} });
  const linksAfterRefused = await countRows("points_x_links", "actor-401");

  const matchingStart = await ask("start", { cookieToken: githubToken("401"), expected: "401", body: { public: true } });
  const flowsAfterMatchingStart = await countRows("points_x_flows", "actor-401");
  const matchingVisibility = await ask("visibility", { cookieToken: githubToken("401"), expected: "401", body: { public: true } });
  const visibilityAfterMatching = await linkVisibility("actor-401");
  const matchingDisconnect = await ask("disconnect", { cookieToken: githubToken("401"), expected: "401", body: {} });
  const afterDisconnect = [await countRows("points_x_links", "actor-401"), await countRows("points_x_flows", "actor-401")];

  expect([walletStart.status, walletStart.error]).toEqual([401, "not_signed_in"]);
  expect([malformedStart.status, malformedStart.error, malformedStart.setCookie]).toEqual([400, "invalid_expected_actor", null]);
  expect([mismatchedStart.status, mismatchedStart.error, mismatchedStart.setCookie]).toEqual([403, "actor_changed", null]);
  expect(flowsAfterRefusedStarts).toBe(0);

  expect([malformedVisibility.status, malformedVisibility.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatchedVisibility.status, mismatchedVisibility.error]).toEqual([403, "actor_changed"]);
  expect(visibilityAfterRefused).toBe(0);

  expect([malformedDisconnect.status, malformedDisconnect.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatchedDisconnect.status, mismatchedDisconnect.error]).toEqual([403, "actor_changed"]);
  expect(linksAfterRefused).toBe(1);

  const authorizationUrl = typeof matchingStart.body.authorizationUrl === "string" ? matchingStart.body.authorizationUrl : "";
  expect([matchingStart.status, authorizationUrl.startsWith("https://x.com/i/oauth2/authorize"), (matchingStart.setCookie ?? "").startsWith("__Host-slop_x_flow_")]).toEqual([200, true, true]);
  expect(flowsAfterMatchingStart).toBe(1);
  expect([matchingVisibility.status, matchingVisibility.body, visibilityAfterMatching]).toEqual([200, { updated: true }, 1]);
  expect([matchingDisconnect.status, matchingDisconnect.body, afterDisconnect]).toEqual([200, { disconnected: true }, [0, 0]]);
});
