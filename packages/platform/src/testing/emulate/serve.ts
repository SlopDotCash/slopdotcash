// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"; spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route"; spec/slopbot/webhookDelivery.md, "Bounded bytes and strict object decoding are required"
import type { ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import {
  CORS_HEADERS,
  type ParsedRequest,
  type WrappedEmulateService,
  asRecord,
  asString,
  createEmulatorServer,
  sendJson,
} from "vibestack/emulate";
import { type GitHubFake, githubFake } from "../github.ts";
import { signedDelivery } from "../github/webhooks.ts";
import { type ProviderAnswer, type ProviderCall, type ProviderFake, type ProviderUsage, providerFake } from "../providers.ts";
import { asFetch } from "../quotes.ts";

export type StandaloneEmulatorName = "github" | "githubusercontent" | "orbio" | "surplusintelligence" | "slopbot";

export interface StandaloneEmulatorOptions {
  readonly service: StandaloneEmulatorName;
  readonly port?: number;
  readonly host?: string;
}

function toWebRequest(parsed: ParsedRequest, targetOrigin: string, rewritePathname?: (pathname: string) => string): Request {
  const pathname = rewritePathname ? rewritePathname(parsed.pathname) : parsed.pathname;
  const nextUrl = new URL(`${pathname}${parsed.url.search}`, targetOrigin);
  const headers = new Headers();
  for (const [k, v] of Object.entries(parsed.headers)) {
    const lower = k.toLowerCase();
    if (lower === "host" || lower === "content-length" || lower === "x-emulate-origin" || lower === "x-emulate-host") continue;
    headers.set(k, v);
  }
  const hasBody = parsed.method !== "GET" && parsed.method !== "HEAD" && parsed.rawBytes.byteLength > 0;
  return new Request(nextUrl.toString(), {
    method: parsed.method,
    headers,
    ...(hasBody ? { body: new Uint8Array(parsed.rawBytes) } : {}),
  });
}

async function writeFetchResponse(fetchRes: Response, outgoing: ServerResponse): Promise<void> {
  if (outgoing.writableEnded || outgoing.destroyed) return;
  const headers: Record<string, string | string[]> = { ...CORS_HEADERS };
  const setCookies = typeof fetchRes.headers.getSetCookie === "function" ? fetchRes.headers.getSetCookie() : [];
  fetchRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "transfer-encoding" || lower === "set-cookie") return;
    headers[lower] = value;
  });
  if (setCookies.length > 0) headers["set-cookie"] = setCookies;
  if (fetchRes.status === 204 || fetchRes.status === 304 || fetchRes.body === null) {
    outgoing.writeHead(fetchRes.status, headers);
    outgoing.end();
    return;
  }
  const bytes = Buffer.from(await fetchRes.arrayBuffer());
  outgoing.writeHead(fetchRes.status, headers);
  outgoing.end(bytes);
}

function githubOriginFor(service: StandaloneEmulatorName, parsed: ParsedRequest): string {
  const explicit = parsed.headers["x-emulate-origin"];
  if (explicit) return explicit;
  if (service === "githubusercontent") return "https://raw.githubusercontent.com";
  if (parsed.pathname.startsWith("/login/oauth/")) return "https://github.com";
  if (parsed.pathname.startsWith("/__raw/")) return "https://raw.githubusercontent.com";
  return "https://api.github.com";
}

function providerOriginFor(service: StandaloneEmulatorName, parsed: ParsedRequest): string {
  const explicit = parsed.headers["x-emulate-origin"];
  if (explicit) return explicit;
  if (service === "surplusintelligence") return "https://api.surplusintelligence.ai";
  return parsed.pathname.endsWith("/anthropic/v1/messages") || parsed.pathname.endsWith("/v1/responses")
    ? "https://api.surplusintelligence.ai"
    : "https://api.orbio.so";
}

function isProviderPath(pathname: string): boolean {
  return pathname.endsWith("/v1/messages") || pathname.endsWith("/anthropic/v1/messages") || pathname.endsWith("/v1/responses");
}

function stringMap(value: unknown): Readonly<Record<string, string>> | undefined {
  const rec = asRecord(value);
  if (rec === undefined) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

function nullableStringMap(value: unknown): Readonly<Record<string, string | null>> | undefined {
  const rec = asRecord(value);
  if (rec === undefined) return undefined;
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === "string" || v === null) out[k] = v;
  }
  return out;
}

function seedGithubWorld(active: GitHubFake, body: unknown) {
  const rec = asRecord(body) ?? {};
  const { world } = active;
  let users = 0;
  let repos = 0;
  let installations = 0;
  let pulls = 0;
  const tokens: Record<string, string> = {};

  if (Array.isArray(rec.users)) {
    for (const raw of rec.users) {
      const u = asRecord(raw);
      if (u === undefined || typeof u.id !== "number" || typeof u.login !== "string") continue;
      if (world.accountById(u.id) === undefined && world.findAccount(u.login) === undefined) {
        const type = u.type === "Bot" ? "Bot" : "User";
        world.addUser({ id: u.id, login: u.login, type, ...(typeof u.nodeId === "string" ? { nodeId: u.nodeId } : {}) });
        users += 1;
      }
      tokens[u.login] = active.tokens.user(u.login);
    }
  }
  if (Array.isArray(rec.orgs)) {
    for (const raw of rec.orgs) {
      const o = asRecord(raw);
      if (o === undefined || typeof o.id !== "number" || typeof o.login !== "string") continue;
      if (world.accountById(o.id) === undefined && world.findAccount(o.login) === undefined) {
        world.addOrg({ id: o.id, login: o.login, ...(typeof o.nodeId === "string" ? { nodeId: o.nodeId } : {}) });
        users += 1;
      }
    }
  }
  if (Array.isArray(rec.repos)) {
    for (const raw of rec.repos) {
      const r = asRecord(raw);
      if (r === undefined || typeof r.id !== "number" || typeof r.owner !== "string" || typeof r.name !== "string") continue;
      const files = stringMap(r.files);
      const symlinks = stringMap(r.symlinks);
      if (world.findRepo(`${r.owner}/${r.name}`) === undefined) {
        world.addRepo({
          id: r.id,
          owner: r.owner,
          name: r.name,
          ...(typeof r.private === "boolean" ? { private: r.private } : {}),
          ...(typeof r.fork === "boolean" ? { fork: r.fork } : {}),
          ...(typeof r.defaultBranch === "string" ? { defaultBranch: r.defaultBranch } : {}),
          ...(typeof r.license === "string" ? { license: { spdx: r.license } } : {}),
          ...(files === undefined ? {} : { files }),
          ...(symlinks === undefined ? {} : { symlinks }),
        });
        repos += 1;
      }
    }
  }
  if (Array.isArray(rec.permissions)) {
    for (const raw of rec.permissions) {
      const p = asRecord(raw);
      if (p === undefined || typeof p.repo !== "string" || typeof p.login !== "string" || typeof p.permission !== "string") continue;
      if (p.permission === "admin" || p.permission === "maintain" || p.permission === "write" || p.permission === "triage" || p.permission === "read" || p.permission === "none") {
        world.setPermission(p.repo, p.login, p.permission);
      }
    }
  }
  if (Array.isArray(rec.installations)) {
    for (const raw of rec.installations) {
      const inst = asRecord(raw);
      if (inst === undefined || typeof inst.id !== "number" || typeof inst.account !== "string") continue;
      if (world.installation(inst.id) === undefined) {
        const repositories = inst.repositories === "all"
          ? "all" as const
          : Array.isArray(inst.repositories)
            ? inst.repositories.filter((item): item is string => typeof item === "string")
            : "all" as const;
        const permissions: Record<string, "read" | "write" | "admin"> = { metadata: "read", contents: "read", issues: "write", pull_requests: "write" };
        const rawPerms = asRecord(inst.permissions);
        if (rawPerms !== undefined) {
          for (const [k, v] of Object.entries(rawPerms)) {
            if (v === "read" || v === "write" || v === "admin") permissions[k] = v;
          }
        }
        world.addInstallation({ id: inst.id, account: inst.account, repositories, permissions });
        installations += 1;
      }
    }
  }
  if (Array.isArray(rec.commits)) {
    for (const raw of rec.commits) {
      const c = asRecord(raw);
      if (c === undefined || typeof c.repo !== "string") continue;
      const files = nullableStringMap(c.files);
      const symlinks = nullableStringMap(c.symlinks);
      world.addCommit(c.repo, {
        ...(typeof c.branch === "string" ? { branch: c.branch } : {}),
        ...(typeof c.author === "string" ? { author: c.author } : {}),
        ...(typeof c.message === "string" ? { message: c.message } : {}),
        ...(files === undefined ? {} : { files }),
        ...(symlinks === undefined ? {} : { symlinks }),
      });
    }
  }
  if (Array.isArray(rec.pulls)) {
    for (const raw of rec.pulls) {
      const pr = asRecord(raw);
      if (pr === undefined || typeof pr.repo !== "string" || typeof pr.author !== "string") continue;
      const files = nullableStringMap(pr.files);
      const branch = typeof pr.headRef === "string" ? pr.headRef : `pr-${pulls + 1}`;
      let headSha = typeof pr.headSha === "string" ? pr.headSha : undefined;
      if (headSha === undefined && files !== undefined) {
        headSha = world.addCommit(pr.repo, {
          branch,
          author: pr.author,
          message: typeof pr.title === "string" ? pr.title : `Commit for ${branch}`,
          files,
        });
      }
      world.addPull({
        repo: pr.repo,
        author: pr.author,
        ...(typeof pr.title === "string" ? { title: pr.title } : {}),
        ...(typeof pr.body === "string" ? { body: pr.body } : {}),
        headRef: branch,
        ...(headSha === undefined ? {} : { headSha }),
        ...(typeof pr.draft === "boolean" ? { draft: pr.draft } : {}),
        ...(typeof pr.mergeable === "boolean" ? { mergeable: pr.mergeable } : {}),
        ...(typeof pr.mergeableState === "string" ? { mergeableState: pr.mergeableState } : {}),
      });
      pulls += 1;
    }
  }
  return {
    ok: true,
    seeded: { users, repos, installations, pulls },
    app: { id: active.app.id, slug: active.app.slug, botId: active.app.bot.id, webhookSecret: active.app.webhookSecret },
    tokens,
  };
}

function registerProviderReply(active: ProviderFake, body: unknown): number {
  const rec = asRecord(body) ?? {};
  const matchSub = asString(rec.match);
  const count = typeof rec.count === "number" && Number.isInteger(rec.count) && rec.count > 0 ? Math.min(rec.count, 50) : 1;
  const predicate = matchSub
    ? (call: ProviderCall) => call.messages.some((m) => m.content.includes(matchSub)) || call.system.includes(matchSub)
    : () => true;
  let answer: ProviderAnswer;
  if (typeof rec.failure === "string") {
    const failure = rec.failure;
    if (failure === "spendDenied") {
      answer = {
        failure: "spendDenied",
        ...(typeof rec.resetsAt === "string" ? { resetsAt: rec.resetsAt } : {}),
        ...(rec.status === 200 || rec.status === 400 ? { status: rec.status } : {}),
      };
    } else if (failure === "rateLimited") {
      answer = {
        failure: "rateLimited",
        ...(typeof rec.retryAfterSeconds === "number" ? { retryAfterSeconds: rec.retryAfterSeconds } : {}),
      };
    } else if (failure === "unavailable" || failure === "malformed" || failure === "timeout" || failure === "tooLarge") {
      answer = { failure };
    } else {
      answer = { failure: "unavailable" };
    }
  } else if (asRecord(rec.raw) !== undefined) {
    const raw = asRecord(rec.raw)!;
    answer = {
      raw: {
        status: typeof raw.status === "number" ? raw.status : 200,
        body: raw.body ?? "",
      },
    };
  } else {
    answer = {
      text: typeof rec.text === "string" ? rec.text : JSON.stringify(rec.text ?? {}),
      ...(typeof rec.model === "string" ? { model: rec.model } : {}),
      ...(typeof rec.stopReason === "string" ? { stopReason: rec.stopReason } : {}),
      ...(typeof rec.truncated === "boolean" ? { truncated: rec.truncated } : {}),
    };
  }
  const usageRec = asRecord(rec.usage);
  const usage: ProviderUsage = usageRec === undefined
    ? {}
    : {
        ...(typeof usageRec.input === "number" ? { input: usageRec.input } : {}),
        ...(typeof usageRec.output === "number" ? { output: usageRec.output } : {}),
        ...(typeof usageRec.cacheRead === "number" ? { cacheRead: usageRec.cacheRead } : {}),
        ...(typeof usageRec.cacheWrite === "number" ? { cacheWrite: usageRec.cacheWrite } : {}),
        ...(typeof usageRec.costMicro === "number" ? { costMicro: usageRec.costMicro } : {}),
        ...(typeof usageRec.costHeader === "string" ? { costHeader: usageRec.costHeader } : {}),
      };
  for (let i = 0; i < count; i += 1) active.reply(predicate, answer, usage);
  return count;
}

export async function startStandaloneEmulator(options: StandaloneEmulatorOptions): Promise<WrappedEmulateService> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 0;
  const service = options.service;
  const hasGithub = service === "github" || service === "githubusercontent" || service === "slopbot";
  const hasProviders = service === "orbio" || service === "surplusintelligence" || service === "slopbot";

  let activeGithub: GitHubFake | undefined = hasGithub ? githubFake() : undefined;
  let githubFetcher = activeGithub ? asFetch(activeGithub.handler) : undefined;
  let activeProviders: ProviderFake | undefined = hasProviders ? providerFake() : undefined;
  let providerFetcher = activeProviders ? asFetch(activeProviders.handler) : undefined;

  const running = await createEmulatorServer<{ readonly service: string; readonly requests: number }>({
    options: { host, port },
    createInitial: () => ({ service, requests: 0 }),
    onReset: () => {
      if (hasGithub) {
        activeGithub = githubFake();
        githubFetcher = asFetch(activeGithub.handler);
      }
      if (hasProviders) {
        activeProviders = providerFake();
        providerFetcher = asFetch(activeProviders.handler);
      }
    },
    onControl: async (req, res) => {
      if (req.pathname === "/__control/seed" && req.method === "POST") {
        if (activeGithub === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support GitHub world seeding` });
          return true;
        }
        sendJson(res, 200, seedGithubWorld(activeGithub, req.body));
        return true;
      }
      if (req.pathname === "/__control/reply" && req.method === "POST") {
        if (activeProviders === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support LLM reply scripting` });
          return true;
        }
        const count = registerProviderReply(activeProviders, req.body);
        sendJson(res, 200, { ok: true, scripted: count });
        return true;
      }
      if (req.pathname === "/__control/calls" && req.method === "GET") {
        sendJson(res, 200, {
          ok: true,
          service,
          githubRequests: activeGithub?.requests ?? [],
          providerCalls: activeProviders?.calls ?? [],
          unanswered: activeProviders?.unanswered ?? [],
          unexpected: activeProviders?.unexpected ?? [],
        });
        return true;
      }
      if (req.pathname === "/__control/webhook" && req.method === "POST") {
        if (activeGithub === undefined) {
          sendJson(res, 400, { ok: false, error: `service ${service} does not support GitHub webhook emission` });
          return true;
        }
        const rec = asRecord(req.body) ?? {};
        const targetUrl = asString(rec.url);
        const event = asString(rec.event);
        const payload = asRecord(rec.payload);
        if (!targetUrl || !event || payload === undefined) {
          sendJson(res, 400, { ok: false, error: "webhook requires url, event, and payload object" });
          return true;
        }
        const signed = signedDelivery(activeGithub.app, event, payload, {
          url: targetUrl,
          ...(typeof rec.installationId === "number" ? { installationId: rec.installationId } : {}),
          ...(typeof rec.deliveryId === "string" ? { deliveryId: rec.deliveryId } : {}),
        });
        const response = await globalThis.fetch(signed);
        sendJson(res, 200, { ok: true, status: response.status, body: await response.text() });
        return true;
      }
      return false;
    },
    onRequest: async (req, res, ctx) => {
      const current = ctx.getState();
      ctx.setState({ service: current.service, requests: current.requests + 1 });
      if (providerFetcher !== undefined && (!hasGithub || isProviderPath(req.pathname))) {
        const webReq = toWebRequest(req, providerOriginFor(service, req));
        const webRes = await providerFetcher(webReq);
        await writeFetchResponse(webRes, res);
        return;
      }
      if (githubFetcher !== undefined) {
        const webReq = toWebRequest(req, githubOriginFor(service, req), (pathname) =>
          pathname.startsWith("/__raw/") ? pathname.slice("/__raw".length) : pathname,
        );
        const webRes = await githubFetcher(webReq);
        await writeFetchResponse(webRes, res);
        return;
      }
      sendJson(res, 404, { error: "not_found" });
    },
  });

  return {
    ...running,
    service,
  };
}

const standaloneServices = new Set<StandaloneEmulatorName>(["github", "githubusercontent", "orbio", "surplusintelligence", "slopbot"]);

function parseArgs(argv: readonly string[]): StandaloneEmulatorOptions {
  let service: StandaloneEmulatorName = "github";
  let port = 0;
  let host = "127.0.0.1";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--service" && next !== undefined && standaloneServices.has(next as StandaloneEmulatorName)) {
      service = next as StandaloneEmulatorName;
      i += 1;
    } else if (arg === "--port" && next !== undefined) {
      port = Number(next) || 0;
      i += 1;
    } else if (arg === "--host" && next !== undefined) {
      host = next;
      i += 1;
    }
  }
  return { service, port, host };
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const running = await startStandaloneEmulator(parseArgs(process.argv.slice(2)));
  const stop = async () => {
    await running.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());
}
