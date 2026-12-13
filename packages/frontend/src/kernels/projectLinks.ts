// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision"; spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"
import { EVM_NATIVE_ASSET, isNetworkKey, NETWORKS, SOLANA_NATIVE_ASSET } from "@repo/settlement/kernels/networks";
import { projectNetworks, type VaultNetwork } from "../../gen/frontend__projectLinks.ts";
import { assetSymbol, CHAIN_NAMES } from "./assetText.ts";

export type LinkInput = { readonly ok: true; readonly value: string | null } | { readonly ok: false; readonly error: string };

export interface VaultDeployment {
  readonly network: string;
  readonly asset?: string;
}

export interface ChainProject {
  readonly escrow?: { readonly deployments: ReadonlyArray<VaultDeployment> };
  readonly securityBounty?: { readonly settlement?: { readonly deployments: ReadonlyArray<VaultDeployment> } };
  readonly rewardAsset?: { readonly network: string; readonly address: string; readonly symbol: string };
}

export interface ProjectChain {
  readonly name: string;
  readonly symbol: string | null;
}

export const maxLinkLength = 500;

const xHandlePattern = /^[A-Za-z0-9_]{1,15}$/u;

const xHosts: ReadonlySet<string> = new Set(["x.com", "www.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com", "m.twitter.com"]);

const schemePattern = /^[a-z][a-z0-9+.-]*:/iu;

const httpsAddressPattern = /^https:\/\/[^/\\]/iu;

const xError = "Enter an X handle such as @slopcash, or its x.com link.";

const hostPortPattern = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+:\d+(?:[/?#]|$)/iu;

const ipv4Pattern = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u;

function nonPublicIpv4(hostname: string): boolean {
  const match = ipv4Pattern.exec(hostname);
  if (match === null) return false;
  const [first = 0, second = 0, third = 0] = match.slice(1).map(Number);
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && (third === 0 || third === 2)) ||
    (first === 192 && second === 88 && third === 99) ||
    (first === 192 && second === 168) ||
    (first === 198 && second >= 18 && second <= 19) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function nonPublicIpv6(hostname: string): boolean {
  const inner = hostname.slice(1, -1).toLowerCase();
  const halves = inner.split("::");
  const parse = (part: string): number[] => (part === "" ? [] : part.split(":").map((group) => Number.parseInt(group, 16)));
  let groups: number[];
  if (halves.length === 2) {
    const left = parse(halves[0] ?? "");
    const right = parse(halves[1] ?? "");
    groups = [...left, ...Array.from({ length: 8 - left.length - right.length }, () => 0), ...right];
  } else {
    groups = parse(inner);
  }
  if (groups.length !== 8 || groups.some((group) => !Number.isInteger(group))) return true;
  const [first = 0, second = 0, third = 0, fourth = 0, fifth = 0, sixth = 0, seventh = 0, eighth = 0] = groups;
  if (groups.every((group) => group === 0)) return true;
  if (first === 0 && second === 0 && third === 0 && fourth === 0 && fifth === 0 && sixth === 0 && seventh === 0 && eighth === 1) return true;
  if (first === 0 && second === 0 && third === 0 && fourth === 0 && fifth === 0 && sixth === 0xffff) {
    return nonPublicIpv4(`${seventh >> 8}.${seventh & 255}.${eighth >> 8}.${eighth & 255}`);
  }
  return (
    (first === 0x0064 && second === 0xff9b) || // NAT64 well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48
    (first === 0x0100 && second === 0 && third === 0 && fourth === 0) || // discard-only 100::/64
    (first === 0x2001 && second < 0x0200) || // IETF protocol assignments 2001::/23 (Teredo, benchmarking, ORCHID)
    (first === 0x2001 && second === 0x0db8) || // documentation 2001:db8::/32
    (first === 0x3fff && (second & 0xf000) === 0) || // documentation 3fff::/20
    first === 0x5f00 || // SRv6 SIDs 5f00::/16
    (first & 0xfe00) === 0xfc00 || // unique-local fc00::/7
    (first & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (first & 0xffc0) === 0xfec0 || // site-local fec0::/10, deprecated
    (first & 0xff00) === 0xff00 // multicast ff00::/8
  );
}

const withScheme = (text: string) => (hostPortPattern.test(text) || !schemePattern.test(text) ? `https://${text}` : text);

/** @throws {never} */
export function normalizeXInput(input: string): LinkInput {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  const handle = text.startsWith("@") ? text.slice(1) : text;
  if (xHandlePattern.test(handle)) return { ok: true, value: `https://x.com/${handle}` };
  const parsed = URL.parse(withScheme(text));
  if (parsed === null) return { ok: false, error: xError };
  const name = parsed.pathname.replace(/\/$/u, "").slice(1);
  const profile =
    (parsed.protocol === "https:" || parsed.protocol === "http:") &&
    xHosts.has(parsed.hostname.toLowerCase()) &&
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.port === "" &&
    parsed.search === "" &&
    parsed.hash === "" &&
    xHandlePattern.test(name);
  return profile ? { ok: true, value: `https://x.com/${name}` } : { ok: false, error: xError };
}

/** @throws {never} */
export function normalizeWebsiteInput(input: string): LinkInput {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  const value = withScheme(text);
  const parsed = URL.parse(value);
  if (parsed === null) return { ok: false, error: "Enter a website address." };
  if (parsed.protocol !== "https:") return { ok: false, error: "Use an https:// address." };
  const hostname = parsed.hostname.replace(/\.$/u, "");
  const ipv6 = hostname.startsWith("[") && hostname.endsWith("]");
  const refused = !httpsAddressPattern.test(value) || value.length > maxLinkLength || parsed.username !== "" || parsed.password !== "" || parsed.hash !== "" || (ipv6 ? nonPublicIpv6(hostname) : !hostname.includes(".") || hostname.split(".").some((label) => label === "") || nonPublicIpv4(hostname)) || /\s/u.test(value);
  return refused ? { ok: false, error: `Enter an https:// address of at most ${maxLinkLength} characters, without a #section.` } : { ok: true, value };
}

/** @throws {never} */
export function xHandle(url: string | undefined): string | null {
  const parsed = url ? URL.parse(url) : null;
  const name = parsed?.pathname.slice(1) ?? "";
  return parsed?.origin === "https://x.com" && xHandlePattern.test(name) ? name : null;
}

/** @throws {never} */
export function xInputValue(url: string | undefined): string {
  const handle = xHandle(url);
  return handle ? `@${handle}` : (url ?? "");
}

/** @throws {never} */
export function withOwnerLinks(links: Readonly<Record<string, string>>, website: string | null, x: string | null): Record<string, string> {
  const rest = Object.entries(links).filter(([name]) => name !== "website" && name !== "x");
  return Object.fromEntries<string>([...rest, ...(website ? ([["website", website]] as const) : []), ...(x ? ([["x", x]] as const) : [])]);
}

function sameAddress(family: "evm" | "solana", left: string, right: string): boolean {
  return family === "evm" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** @throws {never} */
function vaultNetwork(project: ChainProject, deployment: VaultDeployment): VaultNetwork[] {
  if (!isNetworkKey(deployment.network)) return [];
  const network = NETWORKS[deployment.network];
  const asset = deployment.asset ?? "";
  const own = project.rewardAsset;
  const native = network.family === "solana" ? { address: SOLANA_NATIVE_ASSET, symbol: "SOL" } : { address: EVM_NATIVE_ASSET, symbol: "ETH" };
  const symbol = asset === ""
    ? ""
    : ((sameAddress(network.family, asset, native.address) ? native.symbol : undefined) ??
      network.assets.find((entry) => sameAddress(network.family, entry.address, asset))?.symbol ??
      (own !== undefined && own.network === network.chain && sameAddress(network.family, own.address, asset) ? (assetSymbol({ kind: "token", symbol: own.symbol }) ?? "") : ""));
  return [{ network: network.testnet ? `${CHAIN_NAMES[network.chain]} testnet` : CHAIN_NAMES[network.chain], symbol }];
}

/** @throws {never} */
export function projectChains(project: ChainProject): ProjectChain[] {
  const deployments = [...(project.escrow?.deployments ?? []), ...(project.securityBounty?.settlement?.deployments ?? [])];
  return projectNetworks(deployments.flatMap((deployment) => vaultNetwork(project, deployment))).map(({ network, symbol }) => ({ name: network, symbol: symbol === "" ? null : symbol }));
}

/** @throws {never} */
export function websiteLabel(url: string): string {
  const parsed = URL.parse(url);
  if (parsed === null) return url;
  return `${parsed.host.replace(/^www\./u, "")}${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}`;
}
