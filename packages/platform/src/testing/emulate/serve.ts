// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"; spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route"
import { pathToFileURL } from "node:url";
import { type WrappedEmulateService, wrapEmulateService } from "vibestack/emulate";
import { githubFake } from "../github.ts";
import { providerFake } from "../providers.ts";
import { asFetch } from "../quotes.ts";

export type StandaloneEmulatorName = "github" | "orbio" | "surplusintelligence";

export interface StandaloneEmulatorOptions {
  readonly service: StandaloneEmulatorName;
  readonly port?: number;
  readonly host?: string;
}

function rewriteRequest(request: Request, targetOrigin: string, rewritePathname?: (pathname: string) => string): Request {
  const parsed = new URL(request.url);
  const pathname = rewritePathname ? rewritePathname(parsed.pathname) : parsed.pathname;
  const nextUrl = new URL(`${pathname}${parsed.search}`, targetOrigin);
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

function githubOriginFor(request: Request): string {
  const explicit = request.headers.get("x-emulate-origin");
  if (explicit) return explicit;
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/login/oauth/")) return "https://github.com";
  if (pathname.startsWith("/__raw/")) return "https://raw.githubusercontent.com";
  return "https://api.github.com";
}

function providerOriginFor(service: "orbio" | "surplusintelligence", request: Request): string {
  const explicit = request.headers.get("x-emulate-origin");
  if (explicit) return explicit;
  if (service === "surplusintelligence") return "https://api.surplusintelligence.ai";
  const pathname = new URL(request.url).pathname;
  return pathname.endsWith("/anthropic/v1/messages") || pathname.endsWith("/v1/responses")
    ? "https://api.surplusintelligence.ai"
    : "https://api.orbio.so";
}

export async function startStandaloneEmulator(options: StandaloneEmulatorOptions): Promise<WrappedEmulateService> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 0;
  if (options.service === "github") {
    let active = githubFake();
    let fetcher = asFetch(active.handler);
    return wrapEmulateService({
      service: "github",
      options: { host, port },
      target: {
        name: "github",
        fetch: (req) =>
          fetcher(
            rewriteRequest(req, githubOriginFor(req), (pathname) =>
              pathname.startsWith("/__raw/") ? pathname.slice("/__raw".length) : pathname,
            ),
          ),
        reset: () => {
          active = githubFake();
          fetcher = asFetch(active.handler);
        },
      },
    });
  }
  const providerService = options.service;
  let active = providerFake();
  let fetcher = asFetch(active.handler);
  return wrapEmulateService({
    service: providerService,
    options: { host, port },
    target: {
      name: providerService,
      fetch: (req) => fetcher(rewriteRequest(req, providerOriginFor(providerService, req))),
      reset: () => {
        active = providerFake();
        fetcher = asFetch(active.handler);
      },
    },
  });
}

function parseArgs(argv: readonly string[]): StandaloneEmulatorOptions {
  let service: StandaloneEmulatorName = "github";
  let port = 0;
  let host = "127.0.0.1";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--service" && (next === "github" || next === "orbio" || next === "surplusintelligence")) {
      service = next;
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
