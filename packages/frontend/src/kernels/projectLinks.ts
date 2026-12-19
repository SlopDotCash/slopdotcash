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

function ipv6Groups(hostname: string): number[] | undefined {
  if (!hostname.startsWith("[") || !hostname.endsWith("]")) return undefined;
  const halves = hostname.slice(1, -1).split("::");
  if (halves.length > 2) return undefined;
  const parse = (part: string): number[] | undefined => {
    if (part === "") return [];
    const groups: number[] = [];
    for (const piece of part.split(":")) {
      if (piece.includes(".")) {
        const match = ipv4Pattern.exec(piece);
        if (match === null) return undefined;
        const octets = match.slice(1).map(Number);
        if (octets.some((octet) => octet > 255)) return undefined;
        groups.push(((octets[0] ?? 0) << 8) | (octets[1] ?? 0), ((octets[2] ?? 0) << 8) | (octets[3] ?? 0));
      } else if (/^[0-9a-f]{1,4}$/iu.test(piece)) {
        groups.push(Number.parseInt(piece, 16));
      } else return undefined;
    }
    return groups;
  };
  const head = parse(halves[0] ?? "");
  const tail = halves.length === 2 ? parse(halves[1] ?? "") : [];
  if (head === undefined || tail === undefined) return undefined;
  if (halves.length === 1) return head.length === 8 ? head : undefined;
  const missing = 8 - head.length - tail.length;
  return missing >= 1 ? [...head, ...Array.from({ length: missing }, () => 0), ...tail] : undefined;
}

function nonPublicIpv6(hostname: string): boolean {
  const groups = ipv6Groups(hostname);
  if (groups === undefined) return true;
  const [first = 0, second = 0, third = 0, , , sixth = 0, seventh = 0, eighth = 0] = groups;
  const embedded = `${seventh >> 8}.${seventh & 255}.${eighth >> 8}.${eighth & 255}`;
  const head = [first, second, third];
  if (head.every((group) => group === 0) && groups[3] === 0 && groups[4] === 0 && sixth === 0xffff) return nonPublicIpv4(embedded);
  if (first === 0x64 && second === 0xff9b && third === 0 && groups[3] === 0 && groups[4] === 0 && sixth === 0) return nonPublicIpv4(embedded);
  if (first === 0x2002) return nonPublicIpv4(`${second >> 8}.${second & 255}.${third >> 8}.${third & 255}`);
  if ((first & 0xe000) !== 0x2000) return true;
  if (first === 0x2001 && (second === 0 || second === 0xdb8 || second === 0x5 || (second & 0xfff0) === 0x30 || (second === 0x2 && third === 0) || (second & 0xfff0) === 0x10 || (second & 0xfff0) === 0x20)) return true;
  return first === 0x3fff && (second & 0xf000) === 0;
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
  const hostRefused = hostname.startsWith("[") ? nonPublicIpv6(hostname) : !hostname.includes(".") || hostname.split(".").some((label) => label === "") || nonPublicIpv4(hostname);
  const refused = !httpsAddressPattern.test(value) || value.length > maxLinkLength || parsed.username !== "" || parsed.password !== "" || parsed.hash !== "" || hostRefused || /\s/u.test(value);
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
