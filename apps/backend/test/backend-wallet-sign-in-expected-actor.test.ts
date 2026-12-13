// spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"; spec/backend/walletSignIn.md, "An administrator can only turn a member's wallet sign-in off"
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
const memory = openMemoryD1(readMigrations());
const db = memory.database;

const services = Layer.provideMerge(
  Layer.mergeAll(
    CallerLive,
    accountSettings({
      SLOP_ENVIRONMENT: "local",
      PAYMENTS_ALLOWED_ORIGIN: origin,
      TRACE_AUTH_SECRET: "wallet-sign-in-expected-actor-secret-0123456789",
      SLOP_IDENTITY: { fetch: () => Promise.reject(new Error("unused identity fetcher")) },
    }),
  ),
  Layer.mergeAll(d1(db), webCrypto, outbound, rolesFrom({ ADMIN_GITHUB_IDS: "7", PROJECT_MODERATOR_GITHUB_IDS: "" })),
);
const routes = AccountRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>;
const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });
const execution = Context.make(Execution, { context: { waitUntil: () => undefined } });

const githubToken = (githubId: string) => `gh_${githubId}_`.padEnd(48, "x");
const walletToken = (githubId: string) => `ws_${githubId}_`.padEnd(48, "y");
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
    new Request(`${origin}/api/v1/points/${path}`, {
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

beforeAll(async () => {
  const at = "2026-11-01T00:00:00.000Z";
  for (const githubId of ["401", "402", "7"]) {
    await db
      .prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)")
      .bind(`actor-${githubId}`, githubId, `member-${githubId}`, at)
      .run();
    await db
      .prepare("INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00.000Z')")
      .bind(hashOf(githubToken(githubId)), `actor-${githubId}`)
      .run();
  }
  await db
    .prepare("INSERT INTO wallet_sessions (token_hash, actor_id, address, challenge_id, expires_at) VALUES (?, 'actor-401', '0x0000000000000000000000000000000000000401', '00000000000000000000000000000401', '2099-01-01T00:00:00.000Z')")
    .bind(hashOf(walletToken("401")))
    .run();
});

afterAll(async () => {
  await web.dispose();
  memory.close();
});

test('Wallet sign-in setting reads narrow GitHub and wallet sessions with x-slop-expected-github-id (spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session")', async () => {
  const signedOut = await ask("wallet-sign-in/setting", { expected: "401" });
  const malformedGithub = await ask("wallet-sign-in/setting", { cookieToken: githubToken("401"), expected: "0401" });
  const malformedWallet = await ask("wallet-sign-in/setting", { cookieToken: walletToken("401"), expected: "abc" });
  const otherGithub = await ask("wallet-sign-in/setting", { cookieToken: githubToken("401"), expected: "402" });
  const otherWallet = await ask("wallet-sign-in/setting", { cookieToken: walletToken("401"), expected: "402" });
  const selfGithub = await ask("wallet-sign-in/setting", { cookieToken: githubToken("401"), expected: "401" });
  const selfWallet = await ask("wallet-sign-in/setting", { cookieToken: walletToken("401"), expected: "401" });

  expect([signedOut.status, signedOut.error]).toEqual([401, "not_signed_in"]);
  expect([malformedGithub.status, malformedGithub.error]).toEqual([400, "invalid_expected_actor"]);
  expect([malformedWallet.status, malformedWallet.error]).toEqual([400, "invalid_expected_actor"]);
  expect([otherGithub.status, otherGithub.error]).toEqual([403, "actor_changed"]);
  expect([otherWallet.status, otherWallet.error]).toEqual([403, "actor_changed"]);
  expect([selfGithub.status, selfGithub.body]).toEqual([200, { enabled: true, signedInWith: "github" }]);
  expect([selfWallet.status, selfWallet.body]).toEqual([200, { enabled: true, signedInWith: "wallet" }]);
});

test(`Wallet sign-in setting writes and administrator turn-off refuse mismatched or malformed expected actors without mutating another account (spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"; spec/backend/walletSignIn.md, "An administrator can only turn a member's wallet sign-in off")`, async () => {
  const mismatchedGithubWrite = await ask("wallet-sign-in/setting", { cookieToken: githubToken("402"), expected: "401", body: { enabled: false } });
  const bobStillOn = await ask("wallet-sign-in/setting", { cookieToken: githubToken("402"), expected: "402" });

  const mismatchedWalletWrite = await ask("wallet-sign-in/setting", { cookieToken: walletToken("401"), expected: "402", body: { enabled: false } });
  const malformedWrite = await ask("wallet-sign-in/setting", { cookieToken: githubToken("401"), expected: "0401", body: { enabled: false } });
  const aliceStillOn = await ask("wallet-sign-in/setting", { cookieToken: walletToken("401"), expected: "401" });

  const malformedAdmin = await ask("wallet-sign-in/turn-off", { cookieToken: githubToken("7"), expected: "07", body: { githubId: "402" } });
  const mismatchedAdmin = await ask("wallet-sign-in/turn-off", { cookieToken: githubToken("7"), expected: "401", body: { githubId: "402" } });
  const walletAsAdmin = await ask("wallet-sign-in/turn-off", { cookieToken: walletToken("401"), expected: "401", body: { githubId: "402" } });
  const bobBeforeMatchingAdmin = await ask("wallet-sign-in/setting", { cookieToken: githubToken("402"), expected: "402" });

  const matchingWalletWrite = await ask("wallet-sign-in/setting", { cookieToken: walletToken("401"), expected: "401", body: { enabled: false } });
  const matchingAdminOff = await ask("wallet-sign-in/turn-off", { cookieToken: githubToken("7"), expected: "7", body: { githubId: "402" } });

  expect([mismatchedGithubWrite.status, mismatchedGithubWrite.error]).toEqual([403, "actor_changed"]);
  expect(bobStillOn.body.enabled).toBe(true);
  expect([mismatchedWalletWrite.status, mismatchedWalletWrite.error, mismatchedWalletWrite.setCookie]).toEqual([403, "actor_changed", null]);
  expect([malformedWrite.status, malformedWrite.error]).toEqual([400, "invalid_expected_actor"]);
  expect([aliceStillOn.status, aliceStillOn.body]).toEqual([200, { enabled: true, signedInWith: "wallet" }]);

  expect([malformedAdmin.status, malformedAdmin.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatchedAdmin.status, mismatchedAdmin.error]).toEqual([403, "actor_changed"]);
  expect([walletAsAdmin.status, walletAsAdmin.error]).toEqual([401, "not_signed_in"]);
  expect(bobBeforeMatchingAdmin.body.enabled).toBe(true);

  expect([matchingWalletWrite.status, matchingWalletWrite.body.enabled, matchingWalletWrite.setCookie !== null]).toEqual([200, false, true]);
  expect([matchingAdminOff.status, matchingAdminOff.body]).toEqual([200, { enabled: false, githubId: "402", login: "member-402" }]);
});
