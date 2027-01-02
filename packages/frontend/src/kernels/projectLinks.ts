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

/** Parses a bracketed IPv6 hostname into its eight 16-bit groups, or null when malformed. @throws {never} */
function parseIpv6(host: string): readonly number[] | null {
  if (!host.startsWith("[") || !host.endsWith("]")) return null;
  const inner = host.slice(1, -1);
  const doubleColon = inner.indexOf("::");
  if (doubleColon !== -1 && inner.indexOf("::", doubleColon + 2) !== -1) return null;
  const headText = doubleColon === -1 ? inner : inner.slice(0, doubleColon);
  const tailText = doubleColon === -1 ? "" : inner.slice(doubleColon + 2);
  const parsePart = (part: string): readonly number[] | null => {
    if (part === "") return [];
    const segments = part.split(":");
    const groups: number[] = [];
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index] ?? "";
      if (segment.includes(".")) {
        if (index !== segments.length - 1) return null;
        const match = ipv4Pattern.exec(segment);
        if (match === null) return null;
        const [first = 0, second = 0, third = 0, fourth = 0] = match.slice(1).map(Number);
        if (first > 255 || second > 255 || third > 255 || fourth > 255) return null;
        groups.push((first << 8) | second, (third << 8) | fourth);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/u.test(segment)) return null;
        groups.push(Number.parseInt(segment, 16));
      }
    }
    return groups;
  };
  const head = parsePart(headText);
  const tail = parsePart(tailText);
  if (head === null || tail === null) return null;
  if (doubleColon === -1) return head.length === 8 ? head : null;
  const missing = 8 - (head.length + tail.length);
  if (missing < 0) return null;
  return [...head, ...Array<number>(missing).fill(0), ...tail];
}

/** A bracketed IPv6 hostname is public when it is a global unicast address outside the documentation, benchmarking and ORCHID ranges, or an IPv4-mapped address whose embedded IPv4 is public. @throws {never} */
function isPublicIpv6(hostname: string): boolean {
  const groups = parseIpv6(hostname);
  if (groups === null) return false;
  if (groups.every((group) => group === 0)) return false;
  if (groups[7] === 1 && groups.slice(0, 7).every((group) => group === 0)) return false;
  if (((groups[0] ?? 0) & 0xffc0) === 0xfe80) return false;
  if (((groups[0] ?? 0) & 0xfe00) === 0xfc00) return false;
  if (((groups[0] ?? 0) & 0xff00) === 0xff00) return false;
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return false;
  if (groups[0] === 0x2001 && groups[1] === 0x0002 && groups[2] === 0x0000) return false;
  if (groups[0] === 0x2001 && ((groups[1] ?? 0) & 0xfff0) === 0x0020) return false;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    const first = (groups[6] ?? 0) >> 8;
    const second = (groups[6] ?? 0) & 0xff;
    const third = (groups[7] ?? 0) >> 8;
    const fourth = (groups[7] ?? 0) & 0xff;
    return !nonPublicIpv4(`${first}.${second}.${third}.${fourth}`);
  }
  return true;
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
  const refused = !httpsAddressPattern.test(value) || value.length > maxLinkLength || parsed.username !== "" || parsed.password !== "" || parsed.hash !== "" || (!hostname.includes(".") && !isPublicIpv6(hostname)) || hostname.split(".").some((label) => label === "") || nonPublicIpv4(hostname) || /\s/u.test(value);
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
