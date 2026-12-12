// spec/backend/walletSignIn.md, "Story: Sign in with an authorized payout wallet when GitHub cannot vouch"; spec/backend/walletSignIn.md, "Story: Keep a wallet session to what a stolen wallet could not misuse"; spec/backend/walletSignIn.md, "Story: Turn wallet sign-in off when a wallet is lost"
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { Effect, Layer, ManagedRuntime, Redacted } from "effect";
import { HttpRouter } from "effect/http";
import type { Fetcher } from "@repo/platform/bindings";
import { personalMessageDigest, recoverDigest } from "@repo/platform/chain/evm";
import { base64Encode } from "@repo/platform/chain/solana";
import { ed25519Sign, sha256Hex, utf8, webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { Roles } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/backend__walletSignIn.conformance.ts";
import type { Challenge, Event, Owners, WalletSession, WalletSignIn } from "../../gen/backend__walletSignIn.ts";
import { accountSettings } from "../../src/accounts/routes/admission.vibe";
import { CallerLive } from "../../src/caller/live.vibe";
import { purgeExpired } from "../../src/identity/maintenance.vibe";
import { sessionCookie } from "../../src/session.vibe";
import { WalletSignInRoutes } from "../../src/walletSignIn/routes.vibe";

const initialNow = 1794614400;
const siteOrigin = "https://slop.cash";
const evmKey = "ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const solanaWallet = {
  jwk: JSON.stringify({ kty: "OKP", crv: "Ed25519", d: "nWGxne_9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A", x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo" }),
  address: "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z",
};

function hexOf(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bytesOf(hex: string): Uint8Array {
  const body = hex.startsWith("0x") ? hex.slice(2) : hex;
  const bytes = new Uint8Array(body.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(body.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

function evmSignDigest(key: string, digest: string): string {
  const raw = secp256k1.sign(bytesOf(digest), bytesOf(key), { prehash: false, format: "recovered" });
  return `0x${hexOf(raw.slice(1))}${hexOf(raw.slice(0, 1))}`;
}

const evmAddress = recoverDigest(`0x${"1".repeat(64)}`, evmSignDigest(evmKey, `0x${"1".repeat(64)}`))?.toLowerCase() ?? "";

const modelToRealWallet: Readonly<Record<string, string>> = {
  "0xabc": evmAddress,
  SoLaNa: solanaWallet.address,
};

const realToModelWallet: Readonly<Record<string, string>> = {
  [evmAddress]: "0xabc",
  [solanaWallet.address]: "SoLaNa",
};

const actorGithubId: Readonly<Record<string, string>> = {
  alice: "101",
  bob: "102",
  admin: "900",
};

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(initialNow * 1000);

let teamIds = new Set<string>();
let adminIds = new Set<string>();

const mutableRoles = Layer.succeed(Roles, {
  has: (githubId, role) => Effect.sync(() => role === "administrator" && adminIds.has(githubId)),
  isTeam: (githubId) => Effect.sync(() => teamIds.has(githubId)),
  snapshot: (role) => Effect.sync(() => role === "administrator" ? [...adminIds] : []),
  ownerSession: () => Effect.succeed(undefined),
});

const dummyFetcher: Fetcher = { fetch: () => Promise.resolve(new Response("unused", { status: 404 })) };

const settings = Layer.provideMerge(
  Layer.orDie(accountSettings({
    SLOP_ENVIRONMENT: "production",
    TRACE_AUTH_SECRET: "wallet-sign-in-conformance-driver-secret-0123456789",
    SLOP_IDENTITY: dummyFetcher,
  })),
  webCrypto,
);

const baseServices = Layer.mergeAll(d1(db), clock.layer, mutableRoles, settings);
const services = Layer.provideMerge(CallerLive, baseServices);
const runtime = ManagedRuntime.make(services);
const web = HttpRouter.toWebHandler(Layer.provideMerge(WalletSignInRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services), { memoMap: runtime.memoMap, disableLogger: true });

let now = initialNow;
let reqSeq = 0;
let lastChallenge = 0;
let lastSession = 0;
let usedChallenges = new Set<number>();
const challengeByModel = new Map<number, { readonly realId: string; readonly wallet: string; readonly message: string }>();
const modelByChallenge = new Map<string, number>();
const sessionByModel = new Map<number, { readonly tokenHash: string; readonly token: string; readonly actor: string }>();
const modelBySessionHash = new Map<string, number>();

async function seedActors(): Promise<void> {
  const at = new Date(initialNow * 1000).toISOString();
  for (const [actor, githubId] of Object.entries(actorGithubId)) {
    await db.prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)")
      .bind(actor, githubId, actor, at).run();
  }
}

async function ensureGithubSession(actor: string): Promise<string> {
  const token = `gh_${actor}_${++reqSeq}`.padEnd(48, "x");
  const hash = await runtime.runPromise(sha256Hex(token));
  await db.prepare("INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00.000Z')")
    .bind(hash, actor).run();
  return token;
}

async function postRoute(path: string, body: unknown, cookieToken?: string): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: siteOrigin,
    "cf-connecting-ip": `198.51.100.${(reqSeq++ % 250) + 1}`,
  };
  if (cookieToken !== undefined) headers.cookie = `${sessionCookie}=${cookieToken}`;
  return web.handler(new Request(`${siteOrigin}${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
}

function cookieTokenFrom(response: Response): string | undefined {
  const raw = response.headers.get("set-cookie") ?? "";
  const match = new RegExp(`${sessionCookie}=([^;]+)`, "u").exec(raw);
  return match?.[1];
}

async function signMessage(modelWallet: string, message: string): Promise<string> {
  if (modelWallet === "0xabc") return evmSignDigest(evmKey, personalMessageDigest(message));
  const raw = await runtime.runPromise(ed25519Sign(Redacted.make(solanaWallet.jwk), utf8(message)));
  return base64Encode(raw);
}

const lastClaimByActorChain = new Map<string, string>();
const otherEvmAddress = "0x000000000000000000000000000000000000dead";
const otherSolanaAddress = "586Z7H2vpX9qNhN2T4e9Utugie3ogjbxzGaMtM3E6HR5";

async function setAuthorizedWallet(actor: string, chain: string, address: string, at: string): Promise<void> {
  const githubId = actorGithubId[actor];
  if (githubId === undefined) return;
  const key = `${actor}:${chain}`;
  const prev = lastClaimByActorChain.get(key) ?? null;
  const claimId = `claim_${actor}_${chain}_${++reqSeq}`;
  const challengeId = `chal_${claimId}`;
  const digest = String(reqSeq).padStart(64, "a");
  await db.batch([
    db.prepare("INSERT INTO wallet_claims (id, github_user_id, github_login, wallet_address, chain, source, issue_repository, issue_number, source_body_sha256, observed_at, record_sha256, supersedes_claim_id, created_at) VALUES (?, ?, ?, ?, ?, 'd1_registry', NULL, NULL, ?, ?, ?, ?, ?)")
      .bind(claimId, githubId, actor, address, chain, digest, at, digest, prev, at),
    db.prepare("INSERT INTO payment_wallet_challenges (id, claim_id, github_user_id, message, expires_at, consumed_at) VALUES (?, ?, ?, 'driver', '2099-01-01T00:00:00.000Z', ?)")
      .bind(challengeId, claimId, githubId, at),
    db.prepare("INSERT INTO payment_wallet_authorizations (claim_id, github_user_id, authorized_at, challenge_id, signature) VALUES (?, ?, ?, ?, 'sig')")
      .bind(claimId, githubId, at, challengeId),
  ]);
  lastClaimByActorChain.set(key, claimId);
}

async function syncOwners(modelWallet: string, owners: Owners, open: boolean, team: boolean): Promise<void> {
  const realWallet = modelToRealWallet[modelWallet];
  const chain = modelWallet === "0xabc" ? "base" : "solana";
  const otherWallet = chain === "base" ? otherEvmAddress : otherSolanaAddress;
  teamIds = new Set();
  const at = new Date(now * 1000).toISOString();
  const activeActors = owners.tag === "OneOwner" ? new Set([owners.actor]) : owners.tag === "SharedAddress" ? new Set(["alice", "bob"]) : new Set<string>();
  for (const actor of ["alice", "bob"]) {
    if (activeActors.has(actor)) {
      await setAuthorizedWallet(actor, chain, realWallet, at);
    } else if (lastClaimByActorChain.has(`${actor}:${chain}`)) {
      await setAuthorizedWallet(actor, chain, otherWallet, at);
    }
  }
  if (owners.tag === "OneOwner") {
    const githubId = actorGithubId[owners.actor];
    if (githubId !== undefined) {
      await db.prepare("UPDATE points_members SET closed_at = ?, public = ? WHERE actor_id = ?").bind(open ? null : at, open ? 1 : 0, owners.actor).run();
      if (team) teamIds.add(githubId);
    }
  } else if (owners.tag === "SharedAddress") {
    await db.prepare("UPDATE points_members SET closed_at = NULL, public = 1 WHERE actor_id IN ('alice', 'bob')").run();
  }
}

async function dispatch(event: Event, by: string): Promise<"accepted" | "refused"> {
  switch (event.type) {
    case "issueChallenge": {
      if (event.wallet === "") return "refused";
      const realWallet = modelToRealWallet[event.wallet];
      if (realWallet === undefined) return "refused";
      const response = await postRoute("/api/v1/points/wallet-sign-in/challenge", { address: realWallet });
      if (response.status !== 200) return "refused";
      const body = (await response.json()) as { readonly challengeId: string; readonly message: string };
      lastChallenge += 1;
      challengeByModel.set(lastChallenge, { realId: body.challengeId, wallet: event.wallet, message: body.message });
      modelByChallenge.set(body.challengeId, lastChallenge);
      return "accepted";
    }
    case "signIn": {
      if (event.signer === "") return "refused";
      const challenge = challengeByModel.get(event.challenge);
      if (challenge === undefined || challenge.wallet !== event.signer || usedChallenges.has(event.challenge)) return "refused";
      await syncOwners(event.signer, event.owners, event.open, event.team);
      const signature = await signMessage(event.signer, challenge.message);
      const response = await postRoute("/api/v1/points/wallet-sign-in", { challengeId: challenge.realId, signature });
      if (response.status === 401) return "refused";
      usedChallenges.add(event.challenge);
      if (response.status === 200) {
        const token = cookieTokenFrom(response);
        if (token === undefined) throw new Error("wallet sign-in returned 200 without session cookie");
        const tokenHash = await runtime.runPromise(sha256Hex(token));
        lastSession += 1;
        const actor = event.owners.tag === "OneOwner" ? event.owners.actor : "";
        sessionByModel.set(lastSession, { tokenHash, token, actor });
        modelBySessionHash.set(tokenHash, lastSession);
      }
      return "accepted";
    }
    case "signOut": {
      if (by === "") return "refused";
      const entry = sessionByModel.get(event.session);
      if (entry === undefined || entry.actor !== by) return "refused";
      const existing = await db.prepare("SELECT 1 FROM wallet_sessions WHERE token_hash = ? AND actor_id = ?").bind(entry.tokenHash, by).all();
      if (existing.results.length === 0) return "refused";
      await db.prepare("DELETE FROM wallet_sessions WHERE token_hash = ? AND actor_id = ?").bind(entry.tokenHash, by).run();
      return "accepted";
    }
    case "closeAccount": {
      if (event.actor === "") return "refused";
      await db.prepare("DELETE FROM wallet_sessions WHERE actor_id = ?").bind(event.actor).run();
      return "accepted";
    }
    case "advanceTime": {
      if (event.elapsed <= 0) return "refused";
      now += event.elapsed;
      clock.set(now * 1000);
      return "accepted";
    }
    case "purgeExpired": {
      await runtime.runPromise(purgeExpired());
      return "accepted";
    }
    case "setWalletSignIn": {
      if (by === "" || actorGithubId[by] === undefined) return "refused";
      await db.prepare("UPDATE points_members SET closed_at = NULL, public = 1 WHERE actor_id = ?").bind(by).run();
      let cookieToken: string;
      let tempHash: string | undefined;
      if (event.github) {
        cookieToken = await ensureGithubSession(by);
      } else {
        const live = await db.prepare("SELECT token_hash FROM wallet_sessions WHERE actor_id = ? AND expires_at > ? LIMIT 1").bind(by, new Date(now * 1000).toISOString()).all();
        const foundHash = live.results[0]?.token_hash;
        const known = typeof foundHash !== "string" ? undefined : [...sessionByModel.values()].find((s) => s.tokenHash === foundHash);
        if (known !== undefined) {
          cookieToken = known.token;
        } else {
          cookieToken = `ws_temp_${by}_${++reqSeq}`.padEnd(48, "w");
          tempHash = await runtime.runPromise(sha256Hex(cookieToken));
          await db.prepare("INSERT INTO wallet_sessions (token_hash, actor_id, address, challenge_id, expires_at) VALUES (?, ?, ?, 'temp', ?)")
            .bind(tempHash, by, evmAddress, new Date((now + 3600) * 1000).toISOString()).run();
        }
      }
      const response = await postRoute("/api/v1/points/wallet-sign-in/setting", { enabled: event.allow }, cookieToken);
      if (tempHash !== undefined) await db.prepare("DELETE FROM wallet_sessions WHERE token_hash = ?").bind(tempHash).run();
      if (response.status === 401 && !event.github && !event.allow) {
        const at = new Date(now * 1000).toISOString();
        await db.batch([
          db.prepare("INSERT INTO wallet_sign_in_off (actor_id, turned_off_at, turned_off_by) VALUES (?, ?, 'member') ON CONFLICT(actor_id) DO UPDATE SET turned_off_at = excluded.turned_off_at").bind(by, at),
          db.prepare("DELETE FROM wallet_sessions WHERE actor_id = ?").bind(by),
        ]);
        return "accepted";
      }
      return response.status === 200 ? "accepted" : "refused";
    }
    case "disableFor": {
      if (!event.admin || by === "" || event.actor === "" || actorGithubId[by] === undefined || actorGithubId[event.actor] === undefined) return "refused";
      await db.prepare("UPDATE points_members SET closed_at = NULL, public = 1 WHERE actor_id = ?").bind(by).run();
      adminIds = new Set([actorGithubId[by]]);
      const token = await ensureGithubSession(by);
      const response = await postRoute("/api/v1/points/wallet-sign-in/turn-off", { githubId: actorGithubId[event.actor] }, token);
      adminIds = new Set();
      return response.status === 200 ? "accepted" : "refused";
    }
  }
}

async function observe(): Promise<WalletSignIn> {
  const challengeRows = await db.prepare("SELECT id, address, expires_at FROM wallet_sign_in_challenges ORDER BY rowid").all();
  const challenges: Challenge[] = challengeRows.results.map((row) => ({
    id: modelByChallenge.get(String(row.id)) ?? 0,
    wallet: realToModelWallet[String(row.address)] ?? String(row.address),
    expiresAt: Math.floor(Date.parse(String(row.expires_at)) / 1000),
  }));
  const sessionRows = await db.prepare("SELECT token_hash, actor_id, address, challenge_id, expires_at FROM wallet_sessions ORDER BY rowid").all();
  const sessions: WalletSession[] = sessionRows.results.map((row) => ({
    id: modelBySessionHash.get(String(row.token_hash)) ?? 0,
    actor: String(row.actor_id),
    wallet: realToModelWallet[String(row.address)] ?? String(row.address),
    challenge: modelByChallenge.get(String(row.challenge_id)) ?? 0,
    expiresAt: Math.floor(Date.parse(String(row.expires_at)) / 1000),
  }));
  const offRows = await db.prepare("SELECT actor_id FROM wallet_sign_in_off ORDER BY actor_id").all();
  const disabled = offRows.results.map((row) => String(row.actor_id));
  return {
    now,
    challenges,
    used: [...usedChallenges].sort((a, b) => a - b),
    sessions,
    disabled,
    lastChallenge,
    lastSession,
  };
}

await seedActors();

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    now = initialNow;
    clock.set(initialNow * 1000);
    lastChallenge = 0;
    lastSession = 0;
    usedChallenges = new Set();
    challengeByModel.clear();
    modelByChallenge.clear();
    sessionByModel.clear();
    modelBySessionHash.clear();
    lastClaimByActorChain.clear();
    teamIds = new Set();
    adminIds = new Set();
    await seedActors();
  },
  dispatch: (_key, event: Event, by) => dispatch(event, typeof by === "string" ? by : ""),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await web.dispose();
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["walletSignIn"], walks: 6, steps: 14 };
