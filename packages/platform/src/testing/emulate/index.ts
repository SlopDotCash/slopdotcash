// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"; spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route"; spec/fees/conversion.md, "Story: Sign only a reserved, inspected, same-wallet send"
import { type Request as WorkerRequest, Response as WorkerResponse } from "miniflare";
import { outboundVia } from "../../http.vibe";
import { Disconnect, type Handler } from "../../testing.ts";
import { type CloudflareApi, cloudflareApi } from "../cloudflare.ts";
import { type GitHubFake, type GitHubFakeOptions, githubFake } from "../github.ts";
import { type Outbound, githubHosts, providerHosts, quoteHosts } from "../internet.ts";
import { type ProviderFake, type ProviderFakeOptions, providerFake } from "../providers.ts";
import { type QuotesFake, type QuotesOptions, asFetch, quotesFake } from "../quotes.ts";
import {
  type EmulatorControlClient,
  NAMESPACE_HEADER,
  type RecordedRequest,
  type WrappedEmulateService,
  createEmulatorControlClient,
  wrapEmulateService,
} from "vibestack/emulate";
import { type AtprotoEmulator, atprotoHosts, createAtprotoEmulator } from "./atproto.ts";
import { type GitHttpEmulator, createGitHttpEmulator } from "./gitHttp.ts";
import { type RpcEmulator, createRpcEmulator, rpcHostRoutes } from "./rpc.ts";
import { type TangledEmulator, createTangledEmulator, tangledHosts } from "./tangled.ts";
import { type XOAuthEmulator, createXOAuthEmulator, xOAuthHosts } from "./xOAuth.ts";

export {
  type AtprotoCreatedRecord,
  type AtprotoEmulator,
  type AtprotoIdentity,
  type AtprotoPost,
  type AtprotoProfile,
  type AtprotoState,
  atprotoDefaults,
  atprotoHosts,
  createAtprotoEmulator,
} from "./atproto.ts";
export { type GitHttpEmulator, type GitHttpState, createGitHttpEmulator } from "./gitHttp.ts";
export {
  type EvmChainKey,
  type EvmChainState,
  type RpcEmulator,
  type RpcState,
  type SolanaClusterKey,
  type SolanaClusterState,
  createRpcEmulator,
  rpcHostRoutes,
} from "./rpc.ts";
export {
  type PublishedSkillRecord,
  type SkillRegistryEmulator,
  type SkillRegistryState,
  createSkillRegistryEmulator,
  skillRegistryHosts,
} from "./skillRegistry.ts";
export {
  type TangledEmulator,
  type TangledState,
  type TangledTicket,
  type TangledTicketHead,
  type WaybackReplayMode,
  createTangledEmulator,
  tangledDefaults,
  tangledHosts,
} from "./tangled.ts";
export {
  type LocalMergeVerifier,
  type LocalNotifyRecorder,
  type MergeVerifierCallRecord,
  type RecordedNotifyEvent,
  createLocalMergeVerifier,
  createLocalNotifyRecorder,
} from "./mergeVerifier.ts";
export {
  type StandaloneEmulatorName,
  type StandaloneEmulatorOptions,
  startStandaloneEmulator,
} from "./serve.ts";
export {
  type XOAuthCodeRecord,
  type XOAuthEmulator,
  type XOAuthState,
  type XOAuthTokenRecord,
  type XOAuthUser,
  createXOAuthEmulator,
  xOAuthHosts,
} from "./xOAuth.ts";

export type CoreEmulatedServiceName =
  | "github"
  | "providers"
  | "quotes"
  | "cloudflare"
  | "atproto"
  | "tangled"
  | "xOAuth"
  | "rpc";

export type EmulatedServiceName = CoreEmulatedServiceName | "gitHttp";

export interface EmulatedBoxOptions {
  readonly github?: GitHubFakeOptions;
  readonly providers?: ProviderFakeOptions;
  readonly quotes?: QuotesOptions;
  readonly cloudflare?: { readonly accountId?: string };
  readonly gitRoot?: string;
  readonly extraHosts?: Readonly<Record<string, string>>;
}

export interface BoxOutboundRequest extends Outbound {
  readonly service: EmulatedServiceName | "extra" | "loopback" | "unexpected";
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyText: string;
}

export interface CredentialBoundaryRule {
  readonly name: string;
  readonly secret: string;
  readonly allowedHosts: readonly string[];
  readonly allowedServices?: readonly EmulatedServiceName[];
}

export interface EmulatedBox extends AsyncDisposable {
  readonly origins: Readonly<Record<CoreEmulatedServiceName, string>> & { readonly gitHttp?: string };
  readonly allOrigins: readonly string[];
  readonly servers: {
    readonly github: WrappedEmulateService;
    readonly providers: WrappedEmulateService;
    readonly quotes: WrappedEmulateService;
    readonly cloudflare: WrappedEmulateService;
    readonly atproto: AtprotoEmulator;
    readonly tangled: TangledEmulator;
    readonly xOAuth: XOAuthEmulator;
    readonly rpc: RpcEmulator;
    readonly gitHttp?: GitHttpEmulator;
  };
  readonly controls: Readonly<Record<CoreEmulatedServiceName, EmulatorControlClient>> & {
    readonly gitHttp?: EmulatorControlClient;
  };
  readonly fakes: {
    readonly github: GitHubFake;
    readonly providers: ProviderFake;
    readonly quotes: QuotesFake;
    readonly cloudflare: CloudflareApi;
  };
  readonly requests: readonly BoxOutboundRequest[];
  readonly unexpected: readonly Outbound[];
  readonly outboundHandler: Handler;
  /** @throws {never} */
  nodeFetch(defaultNamespace?: string): typeof globalThis.fetch;
  /** @throws {never} */
  nodeFetchLayer(defaultNamespace?: string): ReturnType<typeof outboundVia>;
  /** @throws {never} */
  envBindings(): Readonly<Record<string, string>>;
  /** @throws {Error} */
  assertNoUnexpectedOutbound(): void;
  assertNoCredentialLeak(rules: readonly CredentialBoundaryRule[]): Promise<void>;
  resetAll(namespace?: string): Promise<void>;
  stopAll(): Promise<void>;
}

const cloudflareHosts = ["api.cloudflare.com"] as const;

function rebasedUrl(pathname: string, search: string, targetOrigin: string): URL {
  const url = new URL(targetOrigin);
  url.pathname = pathname;
  url.search = search;
  return url;
}

function rewrittenRequest(request: Request, targetOrigin: string, rewritePathname?: (pathname: string) => string): Request {
  const parsed = new URL(request.url);
  const pathname = rewritePathname ? rewritePathname(parsed.pathname) : parsed.pathname;
  const nextUrl = rebasedUrl(pathname, parsed.search, targetOrigin);
  const headers = new Headers(request.headers);
  headers.delete("x-emulate-origin");
  headers.delete("x-emulate-host");
  const init: RequestInit = { method: request.method, headers };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    Object.assign(init, { duplex: "half" });
  }
  return new Request(nextUrl.toString(), init);
}

function inferGithubOrigin(request: Request): string {
  const explicit = request.headers.get("x-emulate-origin");
  if (explicit) return explicit;
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/login/oauth/")) return "https://github.com";
  if (pathname.startsWith("/__raw/")) return "https://raw.githubusercontent.com";
  return "https://api.github.com";
}

function inferProviderOrigin(request: Request): string {
  const explicit = request.headers.get("x-emulate-origin");
  if (explicit) return explicit;
  const pathname = new URL(request.url).pathname;
  if (pathname.endsWith("/anthropic/v1/messages") || pathname.endsWith("/v1/responses")) {
    return "https://api.surplusintelligence.ai";
  }
  return "https://api.orbio.so";
}

function inferQuoteOrigin(request: Request): string {
  const explicit = request.headers.get("x-emulate-origin");
  if (explicit) return explicit;
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/swap/v1")) return "https://api.jup.ag";
  if (pathname.startsWith("/v1.0/")) return "https://dln.debridge.finance";
  return "https://aggregator-api.kyberswap.com";
}

function isAtprotoDynamicHost(host: string): boolean {
  return host.endsWith(".tngl.sh") || host.endsWith(".host.bsky.network");
}

function normalizedHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

function serializedRequestContains(record: RecordedRequest, secret: string): boolean {
  if (record.path.includes(secret)) return true;
  for (const value of Object.values(record.query)) {
    if (value.includes(secret)) return true;
  }
  for (const value of Object.values(record.headers)) {
    if (value.includes(secret)) return true;
  }
  if (record.body === undefined) return false;
  const text = typeof record.body === "string" ? record.body : JSON.stringify(record.body);
  return text.includes(secret);
}

function outboundRequestContains(record: BoxOutboundRequest, secret: string): boolean {
  if (record.url.includes(secret)) return true;
  if (record.bodyText.includes(secret)) return true;
  for (const value of Object.values(record.headers)) {
    if (value.includes(secret)) return true;
  }
  return false;
}

function hostMatchesRule(host: string, allowedHosts: readonly string[]): boolean {
  const lower = host.toLowerCase();
  return allowedHosts.some((pattern) => {
    const normalized = pattern.toLowerCase();
    if (normalized.startsWith("*.")) {
      const suffix = normalized.slice(1);
      return lower.endsWith(suffix) && lower.length > suffix.length;
    }
    return lower === normalized;
  });
}

function toWorkerHeaders(headers: Headers): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  const setCookies = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    entries.push([key, value]);
  });
  for (const cookie of setCookies) entries.push(["set-cookie", cookie]);
  return entries;
}

async function startOrCleanup<T extends ReadonlyArray<{ readonly stop: () => Promise<void> } | undefined>>(
  promises: { readonly [K in keyof T]: Promise<T[K]> },
): Promise<T> {
  const results = await Promise.allSettled(promises);
  const firstRejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (firstRejected !== undefined) {
    const started = results.flatMap((result) =>
      result.status === "fulfilled" && result.value !== undefined ? [result.value.stop()] : [],
    );
    await Promise.allSettled(started);
    throw firstRejected.reason;
  }
  return results.map((result) => (result as PromiseFulfilledResult<T[number]>).value) as unknown as T;
}

async function startWrappedServices(options: EmulatedBoxOptions) {
  let activeGithub = githubFake(options.github);
  let activeProviders = providerFake(options.providers);
  let activeQuotes = quotesFake(options.quotes);
  let activeCloudflare = cloudflareApi(options.cloudflare);

  let githubFetcher = asFetch(activeGithub.handler);
  let providersFetcher = asFetch(activeProviders.handler);
  let quotesFetcher = asFetch(activeQuotes.handler);
  let cloudflareFetcher = asFetch(activeCloudflare.handler);

  const [github, providers, quotes, cloudflare] = await startOrCleanup([
    wrapEmulateService({
      service: "github",
      target: {
        name: "github",
        fetch: (req) =>
          githubFetcher(
            rewrittenRequest(req, inferGithubOrigin(req), (pathname) =>
              pathname.startsWith("/__raw/") ? pathname.slice("/__raw".length) : pathname,
            ),
          ),
        reset: () => {
          activeGithub = githubFake(options.github);
          githubFetcher = asFetch(activeGithub.handler);
        },
      },
    }),
    wrapEmulateService({
      service: "providers",
      target: {
        name: "providers",
        fetch: (req) => providersFetcher(rewrittenRequest(req, inferProviderOrigin(req))),
        reset: () => {
          activeProviders = providerFake(options.providers);
          providersFetcher = asFetch(activeProviders.handler);
        },
      },
    }),
    wrapEmulateService({
      service: "quotes",
      target: {
        name: "quotes",
        fetch: (req) => quotesFetcher(rewrittenRequest(req, inferQuoteOrigin(req))),
        reset: () => {
          activeQuotes = quotesFake(options.quotes);
          quotesFetcher = asFetch(activeQuotes.handler);
        },
      },
    }),
    wrapEmulateService({
      service: "cloudflare",
      target: {
        name: "cloudflare",
        fetch: (req) => cloudflareFetcher(rewrittenRequest(req, "https://api.cloudflare.com")),
        reset: () => {
          activeCloudflare = cloudflareApi(options.cloudflare);
          cloudflareFetcher = asFetch(activeCloudflare.handler);
        },
      },
    }),
  ] as const);

  const fakes = {
    get github() {
      return activeGithub;
    },
    get providers() {
      return activeProviders;
    },
    get quotes() {
      return activeQuotes;
    },
    get cloudflare() {
      return activeCloudflare;
    },
  };

  const stop = async (): Promise<void> => {
    await Promise.allSettled([github.stop(), providers.stop(), quotes.stop(), cloudflare.stop()]);
  };

  return { github, providers, quotes, cloudflare, fakes, stop };
}

function buildHostMap(
  origins: EmulatedBox["origins"],
  extraHosts?: Readonly<Record<string, string>>,
): Map<string, { readonly service: EmulatedServiceName | "extra"; readonly origin: string }> {
  const map = new Map<string, { readonly service: EmulatedServiceName | "extra"; readonly origin: string }>();
  const register = (hosts: readonly string[], service: EmulatedServiceName, origin: string) => {
    for (const host of hosts) map.set(host.toLowerCase(), { service, origin });
  };
  register(githubHosts, "github", origins.github);
  register(providerHosts, "providers", origins.providers);
  register(quoteHosts, "quotes", origins.quotes);
  register(cloudflareHosts, "cloudflare", origins.cloudflare);
  register(atprotoHosts, "atproto", origins.atproto);
  register(tangledHosts, "tangled", origins.tangled);
  register(xOAuthHosts, "xOAuth", origins.xOAuth);
  register(Object.keys(rpcHostRoutes), "rpc", origins.rpc);
  for (const [host, origin] of Object.entries(extraHosts ?? {})) {
    map.set(host.toLowerCase(), { service: "extra", origin });
  }
  return map;
}

function buildEnvBindings(origins: EmulatedBox["origins"]): Readonly<Record<string, string>> {
  return {
    GITHUB_API_BASE_URL: origins.github,
    GITHUB_WEB_BASE_URL: origins.github,
    GITHUB_RAW_BASE_URL: `${origins.github}/__raw`,
    SURPLUS_BASE_URL: origins.providers,
    ORBIO_BASE_URL: origins.providers,
    CLOUDFLARE_API_BASE_URL: `${origins.cloudflare}/client/v4`,
    BLUESKY_API_BASE_URL: origins.atproto,
    PLC_DIRECTORY_BASE_URL: origins.atproto,
    CLOUDFLARE_DNS_BASE_URL: origins.atproto,
    TANGLED_API_BASE_URL: origins.tangled,
    WAYBACK_BASE_URL: origins.tangled,
    X_API_BASE_URL: origins.xOAuth,
    KYBERSWAP_BASE_URL: origins.quotes,
    JUPITER_API_URL: `${origins.quotes}/swap/v1`,
    DLN_BASE_URL: `${origins.quotes}/v1.0`,
    RPC_URL_BASE: `${origins.rpc}/evm/base`,
    RPC_URL_ETHEREUM: `${origins.rpc}/evm/ethereum`,
    RPC_URL_ROBINHOOD: `${origins.rpc}/evm/robinhood`,
    RPC_URL_SOLANA: `${origins.rpc}/solana/mainnet-beta`,
    SOLANA_RECOVERY_RPC_URL: `${origins.rpc}/solana/recovery`,
    ...(origins.gitHttp ? { GIT_HTTP_BASE_URL: origins.gitHttp } : {}),
  };
}

function findCredentialViolations(
  rules: readonly CredentialBoundaryRule[],
  requests: readonly BoxOutboundRequest[],
  serverEntries: ReadonlyArray<readonly [EmulatedServiceName, { readonly requests: { list(): readonly RecordedRequest[] } }]>,
): string[] {
  const violations: string[] = [];
  for (const rule of rules) {
    if (rule.secret === "") continue;
    for (const req of requests) {
      if (outboundRequestContains(req, rule.secret) && !hostMatchesRule(req.host, rule.allowedHosts)) {
        violations.push(`${rule.name} leaked on outbound ${req.method} ${req.host} (${req.service})`);
      }
    }
    for (const [serviceName, server] of serverEntries) {
      for (const recorded of server.requests.list()) {
        if (!serializedRequestContains(recorded, rule.secret)) continue;
        const hostHeader = recorded.headers["x-emulate-host"];
        const allowedByHost = hostHeader !== undefined && hostMatchesRule(hostHeader, rule.allowedHosts);
        const allowedByService = rule.allowedServices?.includes(serviceName) === true;
        if (!allowedByHost && !allowedByService) {
          violations.push(`${rule.name} leaked into ${serviceName} emulator on ${recorded.method} ${recorded.path}`);
        }
      }
    }
  }
  return violations;
}

export async function startEmulatedBox(options: EmulatedBoxOptions = {}): Promise<EmulatedBox> {
  const [wrapped, atproto, tangled, xOAuth, rpc, gitHttp] = await startOrCleanup([
    startWrappedServices(options),
    createAtprotoEmulator(),
    createTangledEmulator(),
    createXOAuthEmulator(),
    createRpcEmulator(),
    options.gitRoot !== undefined ? createGitHttpEmulator(options.gitRoot) : Promise.resolve(undefined),
  ] as const);

  const origins = {
    github: wrapped.github.origin,
    providers: wrapped.providers.origin,
    quotes: wrapped.quotes.origin,
    cloudflare: wrapped.cloudflare.origin,
    atproto: atproto.origin,
    tangled: tangled.origin,
    xOAuth: xOAuth.origin,
    rpc: rpc.origin,
    ...(gitHttp ? { gitHttp: gitHttp.origin } : {}),
  } as const;

  const allOrigins: readonly string[] = Object.values(origins);
  const ownedLoopbackOrigins = new Set<string>(allOrigins);
  const hostMap = buildHostMap(origins, options.extraHosts);

  const controls = {
    github: createEmulatorControlClient(origins.github),
    providers: createEmulatorControlClient(origins.providers),
    quotes: createEmulatorControlClient(origins.quotes),
    cloudflare: createEmulatorControlClient(origins.cloudflare),
    atproto: createEmulatorControlClient(origins.atproto),
    tangled: createEmulatorControlClient(origins.tangled),
    xOAuth: createEmulatorControlClient(origins.xOAuth),
    rpc: createEmulatorControlClient(origins.rpc),
    ...(gitHttp ? { gitHttp: createEmulatorControlClient(gitHttp.origin) } : {}),
  } as const;

  const requests: BoxOutboundRequest[] = [];
  const unexpected: Outbound[] = [];

  function resolveDestination(url: URL): { readonly service: BoxOutboundRequest["service"]; readonly targetUrl: string } | undefined {
    if (ownedLoopbackOrigins.has(url.origin)) return { service: "loopback", targetUrl: url.href };
    const lowerHost = url.host.toLowerCase();
    const mapped = hostMap.get(lowerHost);
    if (mapped) {
      return { service: mapped.service, targetUrl: rebasedUrl(url.pathname, url.search, mapped.origin).toString() };
    }
    if (isAtprotoDynamicHost(lowerHost)) {
      return { service: "atproto", targetUrl: rebasedUrl(url.pathname, url.search, atproto.origin).toString() };
    }
    return undefined;
  }

  async function forwardRequest(
    method: string,
    urlString: string,
    incomingHeaders: Headers,
    bodyBytes: Uint8Array | undefined,
    signal: AbortSignal | undefined,
    defaultNamespace?: string,
  ): Promise<Response> {
    const url = new URL(urlString);
    const destination = resolveDestination(url);
    const headersRecord = normalizedHeaders(incomingHeaders);
    const bodyText = bodyBytes && bodyBytes.byteLength > 0 ? new TextDecoder().decode(bodyBytes) : "";

    if (!destination) {
      const seen: Outbound = { method, url: url.href, host: url.host };
      unexpected.push(seen);
      requests.push({ ...seen, service: "unexpected", headers: headersRecord, bodyText });
      return new Response(`emulated box blocked unexpected host ${url.host}`, { status: 599 });
    }

    requests.push({ method, url: url.href, host: url.host, service: destination.service, headers: headersRecord, bodyText });

    const forwarded = new Headers();
    incomingHeaders.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower === "host" || lower === "content-length") return;
      forwarded.set(key, value);
    });
    if (destination.service !== "loopback") {
      forwarded.set("x-emulate-host", url.host);
      forwarded.set("x-emulate-origin", url.origin);
    }
    if (defaultNamespace && !forwarded.has(NAMESPACE_HEADER)) {
      forwarded.set(NAMESPACE_HEADER, defaultNamespace);
    }

    const bodyCopy = bodyBytes && bodyBytes.byteLength > 0 ? new Uint8Array(bodyBytes) : undefined;
    try {
      return await globalThis.fetch(destination.targetUrl, {
        method,
        headers: forwarded,
        ...(method !== "GET" && method !== "HEAD" && bodyCopy ? { body: bodyCopy } : {}),
        redirect: "manual",
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (error instanceof TypeError) {
        throw new Disconnect(`emulated upstream disconnected (${url.host}): ${error.message}`);
      }
      throw error;
    }
  }

  const outboundHandler: Handler = async (request: WorkerRequest) => {
    const method = request.method.toUpperCase();
    const bytes = method === "GET" || method === "HEAD" ? undefined : new Uint8Array(await request.arrayBuffer());
    const response = await forwardRequest(method, request.url, new Headers([...request.headers]), bytes, request.signal);
    const body =
      response.status === 204 || response.status === 304 || response.body === null
        ? null
        : new Uint8Array(await response.arrayBuffer());
    return new WorkerResponse(body, { status: response.status, statusText: response.statusText, headers: toWorkerHeaders(response.headers) });
  };

  const nodeFetch = (defaultNamespace?: string): typeof globalThis.fetch => async (input, init) => {
    const req = new Request(input, init);
    const method = req.method.toUpperCase();
    const bytes = method === "GET" || method === "HEAD" ? undefined : new Uint8Array(await req.arrayBuffer());
    try {
      return await forwardRequest(method, req.url, req.headers, bytes, req.signal, defaultNamespace);
    } catch (error) {
      if (error instanceof Disconnect) throw new TypeError(error.message, { cause: error });
      throw error;
    }
  };

  const nodeFetchLayer = (defaultNamespace?: string): ReturnType<typeof outboundVia> => {
    const fetchImpl = nodeFetch(defaultNamespace);
    return outboundVia({ fetch: (request) => fetchImpl(request) });
  };

  const serverEntries: ReadonlyArray<readonly [EmulatedServiceName, { readonly requests: { list(): readonly RecordedRequest[] } }]> = [
    ["github", wrapped.github],
    ["providers", wrapped.providers],
    ["quotes", wrapped.quotes],
    ["cloudflare", wrapped.cloudflare],
    ["atproto", atproto],
    ["tangled", tangled],
    ["xOAuth", xOAuth],
    ["rpc", rpc],
    ...(gitHttp ? ([["gitHttp", gitHttp]] as const) : []),
  ];

  const stopAll = async (): Promise<void> => {
    await Promise.allSettled([
      wrapped.github.stop(),
      wrapped.providers.stop(),
      wrapped.quotes.stop(),
      wrapped.cloudflare.stop(),
      atproto.stop(),
      tangled.stop(),
      xOAuth.stop(),
      rpc.stop(),
      ...(gitHttp ? [gitHttp.stop()] : []),
    ]);
  };

  return {
    origins,
    allOrigins,
    servers: {
      github: wrapped.github,
      providers: wrapped.providers,
      quotes: wrapped.quotes,
      cloudflare: wrapped.cloudflare,
      atproto,
      tangled,
      xOAuth,
      rpc,
      ...(gitHttp ? { gitHttp } : {}),
    },
    controls,
    fakes: wrapped.fakes,
    requests,
    unexpected,
    outboundHandler,
    nodeFetch,
    nodeFetchLayer,
    envBindings: () => buildEnvBindings(origins),
    assertNoUnexpectedOutbound: () => {
      if (unexpected.length === 0) return;
      const summary = unexpected.map((item) => `${item.method} ${item.url}`).join(", ");
      throw new Error(`Unexpected outbound requests left the emulated box (${unexpected.length}): ${summary}`);
    },
    assertNoCredentialLeak: async (rules) => {
      const violations = findCredentialViolations(rules, requests, serverEntries);
      if (violations.length > 0) {
        throw new Error(`Credential boundary violations detected: ${violations.join("; ")}`);
      }
      await Promise.resolve();
    },
    resetAll: async (namespace) => {
      const option = namespace ? { namespace } : { all: true };
      await Promise.all(Object.values(controls).map((control) => control.reset(option)));
      if (!namespace) {
        requests.length = 0;
        unexpected.length = 0;
      }
    },
    stopAll,
    [Symbol.asyncDispose]: stopAll,
  };
}
