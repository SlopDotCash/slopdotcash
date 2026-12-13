// spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it"; spec/backend/tangledLink.md, "Unlinking stops credit for later merges only"
import { createHash } from "node:crypto";
import { Context, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { Request as WebRequest } from "miniflare";
import { afterAll, beforeAll, expect, test } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { Execution } from "@repo/platform/worker";
import { blueskySettings } from "../src/bluesky/settings.vibe";
import { CallerLive } from "../src/caller/live.vibe";
import { sessionCookie } from "../src/session.vibe";
import { TangledLinkRoutes } from "../src/tangled/routes.vibe";
import { type World, blueskyFake, clientKey, tangled, tangledAlice } from "./support/atproto.ts";

const origin = "http://localhost:8789";
const storeKey = "AwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwM";
const world: World = { calls: [], issued: 0, lifetime: 3600, scope: "atproto", refused: new Set(), tangledIssuer: tangled };
const fake = blueskyFake(world);
const memory = openMemoryD1(readMigrations());
const db = memory.database;
const execution = Context.make(Execution, { context: { waitUntil: () => undefined } });

const githubToken = (githubId: string) => `gh_tangled_${githubId}_`.padEnd(48, "x");
const walletToken = (githubId: string) => `ws_tangled_${githubId}_`.padEnd(48, "y");
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

const key = await clientKey();
const net = outboundVia({
  fetch: async (request: Request) => {
    const reply = await fake(new WebRequest(request.url, request));
    return new Response(await reply.arrayBuffer(), { status: reply.status, headers: Object.fromEntries(reply.headers.entries()) });
  },
});
const services = Layer.provideMerge(
  Layer.mergeAll(
    CallerLive,
    blueskySettings({
      BLUESKY_REPLY: "off",
      TANGLED_LINK: "on",
      BLUESKY_CLIENT_KEY: key,
      BLUESKY_STORE_KEY: storeKey,
    }),
  ),
  Layer.mergeAll(d1(db), webCrypto, net),
);
const routes = TangledLinkRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>;
const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });

let clientSeq = 0;

interface AskedOptions {
  readonly method?: "GET" | "POST" | "DELETE";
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
    new Request(`${origin}/api/v1/${path}`, {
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
  };
}

beforeAll(async () => {
  const at = "2026-11-01T00:00:00.000Z";
  for (const [githubId, login] of [
    ["101", "alice-gh"],
    ["202", "bob-gh"],
  ] as const) {
    await db
      .prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)")
      .bind(`actor-${githubId}`, githubId, login, at)
      .run();
    await db
      .prepare("INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00.000Z')")
      .bind(hashOf(githubToken(githubId)), `actor-${githubId}`)
      .run();
  }
  await db
    .prepare("INSERT INTO wallet_sessions (token_hash, actor_id, address, challenge_id, expires_at) VALUES (?, 'actor-202', '0x0000000000000000000000000000000000000202', '00000000000000000000000000000202', '2099-01-01T00:00:00.000Z')")
    .bind(hashOf(walletToken("202")))
    .run();
  await db
    .prepare("INSERT INTO tangled_links (github_id, github_node_id, github_login, did, handle, linked_at) VALUES ('202', 'actor-202', 'bob-gh', ?, 'alice.tngl.sh', '2026-12-01T00:00:00.000Z')")
    .bind(tangledAlice)
    .run();
});

afterAll(async () => {
  await web.dispose();
  memory.close();
});

test(`Tangled link reads narrow GitHub sessions with x-slop-expected-github-id and refuse wallet sessions (spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it")`, async () => {
  const signedOut = await ask("tangled-link", { method: "GET", expected: "0202" });
  const walletOnly = await ask("tangled-link", { method: "GET", cookieToken: walletToken("202"), expected: "202" });
  const malformed = await ask("tangled-link", { method: "GET", cookieToken: githubToken("202"), expected: "0202" });
  const mismatched = await ask("tangled-link", { method: "GET", cookieToken: githubToken("202"), expected: "101" });
  const matching = await ask("tangled-link", { method: "GET", cookieToken: githubToken("202"), expected: "202" });

  expect([signedOut.status, signedOut.error]).toEqual([401, "not_signed_in"]);
  expect([walletOnly.status, walletOnly.error]).toEqual([401, "not_signed_in"]);
  expect([malformed.status, malformed.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatched.status, mismatched.error]).toEqual([403, "actor_changed"]);
  expect([matching.status, matching.body]).toEqual([
    200,
    { link: { did: tangledAlice, handle: "alice.tngl.sh", linkedAt: "2026-12-01T00:00:00.000Z" } },
  ]);
});

test(`Tangled link start and unlink refuse malformed or mismatched x-slop-expected-github-id without mutating another account (spec/backend/accounts.md, "Members are keyed by an immutable actor and numeric GitHub ID, and sessions by server-issued IDs"; spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it"; spec/backend/tangledLink.md, "Unlinking stops credit for later merges only")`, async () => {
  world.calls.splice(0);

  const signedOutStart = await ask("tangled-link/start", { body: { handle: "alice.tngl.sh" }, expected: "0202" });
  const walletStart = await ask("tangled-link/start", { cookieToken: walletToken("202"), expected: "202", body: { handle: "alice.tngl.sh" } });
  const malformedStart = await ask("tangled-link/start", { cookieToken: githubToken("202"), expected: "abc", body: { handle: "alice.tngl.sh" } });
  const mismatchedStart = await ask("tangled-link/start", { cookieToken: githubToken("202"), expected: "101", body: { handle: "alice.tngl.sh" } });

  const signedOutUnlink = await ask("tangled-link", { method: "DELETE", expected: "0202" });
  const walletUnlink = await ask("tangled-link", { method: "DELETE", cookieToken: walletToken("202"), expected: "202" });
  const malformedUnlink = await ask("tangled-link", { method: "DELETE", cookieToken: githubToken("202"), expected: "" });
  const mismatchedUnlink = await ask("tangled-link", { method: "DELETE", cookieToken: githubToken("202"), expected: "101" });

  const flowsAfterRefused = await db.prepare("SELECT state_hash FROM tangled_link_flows").all();
  const rateAfterRefused = await db.prepare("SELECT * FROM identity_rate_limits").all();
  const linksAfterRefused = await db.prepare("SELECT github_id, did FROM tangled_links").all();

  expect([signedOutStart.status, signedOutStart.error]).toEqual([401, "not_signed_in"]);
  expect([walletStart.status, walletStart.error]).toEqual([401, "not_signed_in"]);
  expect([malformedStart.status, malformedStart.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatchedStart.status, mismatchedStart.error]).toEqual([403, "actor_changed"]);
  expect([signedOutUnlink.status, signedOutUnlink.error]).toEqual([401, "not_signed_in"]);
  expect([walletUnlink.status, walletUnlink.error]).toEqual([401, "not_signed_in"]);
  expect([malformedUnlink.status, malformedUnlink.error]).toEqual([400, "invalid_expected_actor"]);
  expect([mismatchedUnlink.status, mismatchedUnlink.error]).toEqual([403, "actor_changed"]);
  expect(world.calls).toEqual([]);
  expect(flowsAfterRefused.results).toEqual([]);
  expect(rateAfterRefused.results).toEqual([]);
  expect(linksAfterRefused.results).toEqual([{ github_id: "202", did: tangledAlice }]);

  const matchingStart = await ask("tangled-link/start", { cookieToken: githubToken("202"), expected: "202", body: { handle: "alice.tngl.sh" } });
  const flowsAfterStart = await db.prepare("SELECT github_id FROM tangled_link_flows").all();
  expect(matchingStart.status).toBe(200);
  expect(typeof matchingStart.body.authorizationUrl).toBe("string");
  expect(flowsAfterStart.results).toEqual([{ github_id: "202" }]);

  const matchingUnlink = await ask("tangled-link", { method: "DELETE", cookieToken: githubToken("202"), expected: "202" });
  const linksAfterUnlink = await db.prepare("SELECT github_id FROM tangled_links").all();
  expect([matchingUnlink.status, matchingUnlink.body]).toEqual([200, { unlinked: true }]);
  expect(linksAfterUnlink.results).toEqual([]);
});
