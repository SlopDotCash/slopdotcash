import net from "node:net";
import { defineCommand, type CommandResult } from "../runner.ts";
import { readJson } from "./publicRead.ts";
import { normalizeOrigin } from "./verifyLive.ts";

type InvoiceAction =
  | "list"
  | "inspect"
  | "attributions"
  | "issue"
  | "record-payment"
  | "link-funding"
  | "request-refund"
  | "complete-refund"
  | "void";

const ACTIONS: readonly InvoiceAction[] = [
  "list",
  "inspect",
  "attributions",
  "issue",
  "record-payment",
  "link-funding",
  "request-refund",
  "complete-refund",
  "void",
];

const STATUS_VALUES = [
  "issued",
  "voided",
  "paid_awaiting_funding",
  "vault_funded",
  "refund_requested",
  "refunded",
] as const;

const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/u;
const MAX_OPERATOR_RESPONSE_BYTES = 4 * 1024 * 1024;

function isAction(value: string | undefined): value is InvoiceAction {
  return value !== undefined && ACTIONS.some((action) => action === value);
}

function isStatus(value: string): boolean {
  return STATUS_VALUES.some((status) => status === value);
}

function parsePositiveInt(raw: string | undefined, flagName: string): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly message: string } {
  if (raw === undefined || !/^[1-9]\d{0,15}$/u.test(raw.trim())) {
    return { ok: false, message: `Pass ${flagName} as a positive integer.` };
  }
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { ok: false, message: `${flagName} must be a safe positive integer.` };
  }
  return { ok: true, value };
}

function parseNonNegativeInt(raw: string | undefined, flagName: string): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly message: string } {
  if (raw === undefined || !/^(?:0|[1-9]\d{0,8})$/u.test(raw.trim())) {
    return { ok: false, message: `Pass ${flagName} as a non-negative integer.` };
  }
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < 0) {
    return { ok: false, message: `${flagName} must be a safe non-negative integer.` };
  }
  return { ok: true, value };
}

function requireNonEmpty(raw: string | undefined, flagName: string, maxLength: number): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly message: string } {
  const trimmed = raw?.trim() ?? "";
  if (trimmed.length < 1 || trimmed.length > maxLength) {
    return { ok: false, message: `Pass ${flagName} (1..${String(maxLength)} characters).` };
  }
  return { ok: true, value: trimmed };
}

function validateOptionalHttpsUrl(raw: string | undefined): { readonly ok: true; readonly value: string | null } | { readonly ok: false; readonly message: string } {
  if (raw === undefined) return { ok: true, value: null };
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 200 || !trimmed.startsWith("https://")) {
    return { ok: false, message: "--funder-url must be a valid https:// URL (at most 200 characters)." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "" || parsed.hostname.length === 0 || isNonPublicHost(parsed.hostname)) {
      return { ok: false, message: "--funder-url must be a valid public https:// URL without credentials." };
    }
    return { ok: true, value: trimmed };
  } catch {
    return { ok: false, message: "--funder-url must be a valid https:// URL." };
  }
}

function isNonPublicIpv4(host: string): boolean {
  const [first = 0, second = 0, third = 0] = host.split(".").map(Number);
  return (
    first === 0 || first === 10 || first === 127 ||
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

function ipv6Groups(bare: string): readonly number[] | null {
  const halves = bare.split("::");
  if (halves.length > 2) return null;
  const parseSide = (side: string): number[] | null => {
    if (side === "") return [];
    const groups: number[] = [];
    for (const part of side.split(":")) {
      if (!/^[0-9a-f]{1,4}$/u.test(part)) return null;
      groups.push(Number.parseInt(part, 16));
    }
    return groups;
  };
  const head = parseSide(halves[0] ?? "");
  const tail = halves.length === 2 ? parseSide(halves[1] ?? "") : [];
  if (head === null || tail === null) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  if (head.length + tail.length > 7) return null;
  return [...head, ...Array.from({ length: 8 - head.length - tail.length }, () => 0), ...tail];
}

function embeddedIpv4IsNonPublic(high: number, low: number): boolean {
  return isNonPublicIpv4(`${String(high >> 8)}.${String(high & 0xff)}.${String(low >> 8)}.${String(low & 0xff)}`);
}

function isNonPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  if (
    host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
    host === "internal" || host.endsWith(".internal") ||
    host === "home.arpa" || host.endsWith(".home.arpa")
  ) return true;
  const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (net.isIPv4(bare)) return isNonPublicIpv4(bare);
  if (!net.isIPv6(bare)) return false;
  const g = ipv6Groups(bare);
  if (g === null) return true;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;
  // Embedded IPv4 in a known translation/tunnelling prefix is only as
  // public as the IPv4 it carries: IPv4-mapped ::ffff:0:0/96,
  // IPv4-compatible ::/96, IPv4-translated ::ffff:0:0:0/96, NAT64
  // well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48, 6to4
  // 2002::/16, and the Teredo server address in 2001::/32.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0 || g5 === 0xffff)) {
    return embeddedIpv4IsNonPublic(g6, g7);
  }
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0) {
    return embeddedIpv4IsNonPublic(g6, g7);
  }
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return embeddedIpv4IsNonPublic(g6, g7);
  }
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) {
    return embeddedIpv4IsNonPublic(g3, g4) || embeddedIpv4IsNonPublic(g6, g7);
  }
  if (g0 === 0x2002) return embeddedIpv4IsNonPublic(g1, g2);
  if (g0 === 0x2001 && g1 === 0) return embeddedIpv4IsNonPublic(g2, g3);
  return (
    (g0 >= 0xfe80 && g0 <= 0xfebf) || // link-local fe80::/10
    (g0 >= 0xfc00 && g0 <= 0xfdff) || // unique-local fc00::/7
    g0 >= 0xff00 || // multicast ff00::/8
    (g0 === 0x2001 && g1 === 0x0db8) || // documentation 2001:db8::/32
    (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) // discard 100::/64
  );
}

function isLoopbackOrigin(origin: string): boolean {
  const rawHost = new URL(origin).hostname.toLowerCase();
  const host = rawHost.startsWith("[") && rawHost.endsWith("]") ? rawHost.slice(1, -1) : rawHost;
  if (host === "localhost" || host === "localhost.") return true;
  if (net.isIPv4(host)) return host.startsWith("127.");
  return host === "::1" || host.startsWith("::ffff:7f");
}

function hasInvalidHeaderByte(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if ((code < 0x20 && code !== 0x09) || code === 0x7f || code > 0xff) {
      return true;
    }
  }
  return false;
}

type CookieResolution =
  | { readonly ok: true; readonly cookie: string }
  | { readonly ok: false; readonly message: string };

function resolveCookie(flagCookie: string | undefined): CookieResolution {
  const value = (flagCookie ?? process.env.SLOP_OPERATOR_COOKIE ?? "").trim();
  if (value.length === 0) {
    return {
      ok: false,
      message: "Pass --cookie <session-cookie> or set SLOP_OPERATOR_COOKIE for operator USD invoice commands.",
    };
  }
  if (hasInvalidHeaderByte(value)) {
    return {
      ok: false,
      message: "Invalid operator session cookie (contains control or non-ASCII characters).",
    };
  }
  return { ok: true, cookie: value };
}

function formatUsdCents(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBoundedText(response: Response, pathname: string): Promise<string> {
  const body = response.body;
  if (body === null) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_OPERATOR_RESPONSE_BYTES) {
      throw new Error(`${pathname} exceeded ${String(MAX_OPERATOR_RESPONSE_BYTES)} bytes`);
    }
    return text;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_OPERATOR_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error(`${pathname} exceeded ${String(MAX_OPERATOR_RESPONSE_BYTES)} bytes`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(joined);
}

interface OperatorCallResult {
  readonly ok: boolean;
  readonly status: number;
  readonly payload: unknown;
}

async function callOperatorApi(options: {
  readonly origin: string;
  readonly method: "GET" | "POST";
  readonly pathname: string;
  readonly cookie: string;
  readonly body?: Record<string, unknown>;
}): Promise<OperatorCallResult> {
  const baseOrigin = new URL(options.origin).origin;
  const target = new URL(options.pathname, baseOrigin);
  if (target.origin !== baseOrigin) {
    throw new Error(`${options.pathname} escapes origin ${baseOrigin}`);
  }
  const headers: Record<string, string> = {
    accept: "application/json",
    cookie: options.cookie,
  };
  let serialized: string | undefined;
  if (options.method === "POST") {
    headers.origin = baseOrigin;
    headers["content-type"] = "application/json";
    serialized = JSON.stringify(options.body ?? {});
  }
  const response = await fetch(target, {
    method: options.method,
    redirect: "manual",
    headers,
    ...(serialized !== undefined ? { body: serialized } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => undefined);
    return {
      ok: false,
      status: response.status,
      payload: { error: "Unexpected HTTP redirect refused." },
    };
  }
  const text = await readBoundedText(response, options.pathname);
  let payload: unknown = null;
  if (text.trim().length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = { raw: text.slice(0, 200) };
    }
  }
  return { ok: response.ok, status: response.status, payload };
}

function errorResultFromCall(call: OperatorCallResult, pathname: string): CommandResult {
  const detail = isRecord(call.payload) && typeof call.payload.message === "string"
    ? call.payload.message
    : isRecord(call.payload) && typeof call.payload.error === "string"
      ? call.payload.error
      : `HTTP ${String(call.status)}`;
  return {
    ok: false,
    message: `${pathname} answered ${String(call.status)}: ${detail}`,
    exitCode: 1,
    data: { status: call.status, response: call.payload },
  };
}

function strOf(value: unknown, fallback = "?"): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
}

function summarizeInvoiceLine(row: Record<string, unknown>): string {
  const id = strOf(row.id);
  const num = strOf(row.invoiceNumber);
  const project = strOf(row.projectId);
  const funder = strOf(row.funderName);
  const amount = typeof row.amountCents === "number" ? formatUsdCents(row.amountCents) : "?";
  const status = strOf(row.status);
  const overdue = row.gapOverdue === true ? " [GAP OVERDUE]" : row.withinGap === true ? " [within gap]" : "";
  return `  #${id} ${num} · ${project} · ${funder} · ${amount} · ${status}${overdue}`;
}

async function runAttributions(origin: string, rawProject: string | undefined): Promise<CommandResult> {
  const project = rawProject?.trim() ?? "";
  if (!PROJECT_ID_PATTERN.test(project)) {
    return { ok: false, message: "Pass a valid --project <slug>.", exitCode: 2 };
  }
  const attrPath = `/api/v1/payments/projects/${encodeURIComponent(project)}/invoice-attributions`;
  const depositsPath = `/api/v1/payments/projects/${encodeURIComponent(project)}/deposits`;
  try {
    const [attrRaw, depositsRaw] = await Promise.all([
      readJson(origin, attrPath),
      readJson(origin, depositsPath),
    ]);
    const attributions = isRecord(attrRaw) && Array.isArray(attrRaw.attributions) ? attrRaw.attributions : [];
    const deposits = isRecord(depositsRaw) && Array.isArray(depositsRaw.deposits) ? depositsRaw.deposits : [];
    const linkedDepositCount = deposits.filter((item) => isRecord(item) && isRecord(item.invoiceAttribution)).length;
    const lines = [
      `Project ${project}: ${String(attributions.length)} vaulted USD invoice attribution(s), ${String(linkedDepositCount)} linked in Funded by deposits (${String(deposits.length)} deposits shown)`,
      ...attributions.map((item) => {
        if (!isRecord(item)) return "  (invalid attribution entry)";
        const num = strOf(item.invoiceNumber);
        const funder = strOf(item.funderName);
        const amount = typeof item.amountCents === "number" ? formatUsdCents(item.amountCents) : "?";
        const dep = isRecord(item.deposit)
          ? `${strOf(item.deposit.network, "")}:${strOf(item.deposit.transactionId, "")}:${strOf(item.deposit.eventIndex, "")}`
          : "?";
        return `  ${num} · ${funder} · ${amount} · deposit ${dep}`;
      }),
    ];
    return {
      ok: true,
      data: {
        projectId: project,
        attributions,
        linkedDepositCount,
        depositsShown: deposits.length,
        servedAt: isRecord(attrRaw) && typeof attrRaw.servedAt === "string" ? attrRaw.servedAt : null,
      },
      lines,
    };
  } catch (error: unknown) {
    return { ok: false, message: error instanceof Error ? error.message : String(error), exitCode: 1 };
  }
}

export const usdInvoiceCommand = defineCommand({
  name: "usd-invoice",
  summary: "Issue, record off-chain USD payments, link vault deposits, refund, or inspect USD invoice attributions",
  usage: "pnpm cli usd-invoice <list|inspect|attributions|issue|record-payment|link-funding|request-refund|complete-refund|void> [options] [--json]",
  flags: {
    url: {
      kind: "string",
      short: "u",
      description: "Site origin (defaults to https://slop.cash)",
    },
    cookie: {
      kind: "string",
      description: "Operator session cookie (or set SLOP_OPERATOR_COOKIE)",
    },
    id: {
      kind: "string",
      description: "Positive integer invoice ID",
    },
    "invoice-number": {
      kind: "string",
      description: "Invoice reference number (for issue)",
    },
    project: {
      kind: "string",
      short: "p",
      description: "Project slug (for issue, attributions, or list filter)",
    },
    programme: {
      kind: "string",
      description: "Programme kind, e.g. sponsor-programme (for issue)",
    },
    "funder-name": {
      kind: "string",
      description: "Public funder name shown in Funded by receipts (for issue)",
    },
    "funder-url": {
      kind: "string",
      description: "Optional https:// public funder URL (for issue)",
    },
    "amount-cents": {
      kind: "string",
      description: "Positive USD amount in cents (for issue)",
    },
    "gap-limit-seconds": {
      kind: "string",
      description: "Positive funding-gap window in seconds (for issue)",
    },
    "payment-ref": {
      kind: "string",
      description: "Secret off-chain payment reference (for record-payment; never echoed)",
    },
    "refund-ref": {
      kind: "string",
      description: "Secret off-chain refund reference (for complete-refund; never echoed)",
    },
    network: {
      kind: "string",
      description: "Deposit network key, e.g. base-mainnet (for link-funding)",
    },
    vault: {
      kind: "string",
      description: "Vault address (for link-funding)",
    },
    "tx-id": {
      kind: "string",
      description: "Finalized deposit transaction hash or signature (for link-funding)",
    },
    "event-index": {
      kind: "string",
      description: "Non-negative deposit event/log index (for link-funding)",
    },
    status: {
      kind: "string",
      description: "Optional status filter for list",
    },
  },
  run: async ({ flags, positionals }) => {
    const action = positionals[0];
    if (positionals.length > 1) {
      return {
        ok: false,
        message: `Unexpected positional argument "${positionals[1] ?? ""}".`,
        exitCode: 2,
      };
    }
    if (!isAction(action)) {
      return {
        ok: false,
        message: `Pass a subcommand: ${ACTIONS.join(", ")}.`,
        exitCode: 2,
      };
    }

    const rawUrl = flags.url ?? "https://slop.cash";
    const origin = normalizeOrigin(rawUrl);
    if (origin === undefined) {
      return { ok: false, message: `Invalid origin "${rawUrl}".`, exitCode: 2 };
    }

    if (action === "attributions") {
      return runAttributions(origin, flags.project);
    }

    if (origin.startsWith("http://") && !isLoopbackOrigin(origin)) {
      return {
        ok: false,
        message: `Refusing insecure HTTP origin "${origin}" for operator USD invoice commands. Use https:// (http:// is allowed only for loopback).`,
        exitCode: 2,
      };
    }

    const resolvedCookie = resolveCookie(flags.cookie);
    if (!resolvedCookie.ok) {
      return {
        ok: false,
        message: resolvedCookie.message,
        exitCode: 2,
      };
    }
    const cookie = resolvedCookie.cookie;

    switch (action) {
      case "list": {
        const params = new URLSearchParams();
        if (flags.project !== undefined) {
          const project = flags.project.trim();
          if (!PROJECT_ID_PATTERN.test(project)) {
            return { ok: false, message: "Invalid --project slug.", exitCode: 2 };
          }
          params.set("project", project);
        }
        if (flags.status !== undefined) {
          const status = flags.status.trim();
          if (!isStatus(status)) {
            return { ok: false, message: `Invalid --status. Expected one of: ${STATUS_VALUES.join(", ")}.`, exitCode: 2 };
          }
          params.set("status", status);
        }
        const query = params.toString();
        const pathname = `/api/v1/operator/usd-invoices${query.length > 0 ? `?${query}` : ""}`;
        const call = await callOperatorApi({ origin, method: "GET", pathname, cookie });
        if (!call.ok) return errorResultFromCall(call, pathname);
        const invoices = isRecord(call.payload) && Array.isArray(call.payload.invoices) ? call.payload.invoices : [];
        const lines = [
          `USD invoices (${String(invoices.length)}):`,
          ...invoices.filter(isRecord).map(summarizeInvoiceLine),
        ];
        return { ok: true, data: call.payload, lines };
      }
      case "inspect": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const pathname = `/api/v1/operator/usd-invoices/${String(id.value)}`;
        const call = await callOperatorApi({ origin, method: "GET", pathname, cookie });
        if (!call.ok) return errorResultFromCall(call, pathname);
        const invoice = isRecord(call.payload) && isRecord(call.payload.invoice) ? call.payload.invoice : undefined;
        const events = isRecord(call.payload) && Array.isArray(call.payload.events) ? call.payload.events : [];
        const lines = [
          invoice ? summarizeInvoiceLine(invoice).trimStart() : `Invoice #${String(id.value)}`,
          `Events (${String(events.length)}):`,
          ...events.filter(isRecord).map((ev) => `  ${strOf(ev.occurredAt)} · ${strOf(ev.eventType)} · actor ${strOf(ev.actorGithubId)}`),
        ];
        return { ok: true, data: call.payload, lines };
      }
      case "issue": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const invoiceNumber = requireNonEmpty(flags["invoice-number"], "--invoice-number", 80);
        if (!invoiceNumber.ok) return { ok: false, message: invoiceNumber.message, exitCode: 2 };
        const project = flags.project?.trim() ?? "";
        if (!PROJECT_ID_PATTERN.test(project)) {
          return { ok: false, message: "Pass a valid --project <slug>.", exitCode: 2 };
        }
        const programme = requireNonEmpty(flags.programme, "--programme", 80);
        if (!programme.ok) return { ok: false, message: programme.message, exitCode: 2 };
        const funderName = requireNonEmpty(flags["funder-name"], "--funder-name", 120);
        if (!funderName.ok) return { ok: false, message: funderName.message, exitCode: 2 };
        const funderUrl = validateOptionalHttpsUrl(flags["funder-url"]);
        if (!funderUrl.ok) return { ok: false, message: funderUrl.message, exitCode: 2 };
        const amountCents = parsePositiveInt(flags["amount-cents"], "--amount-cents");
        if (!amountCents.ok) return { ok: false, message: amountCents.message, exitCode: 2 };
        const gapLimitSeconds = parsePositiveInt(flags["gap-limit-seconds"], "--gap-limit-seconds");
        if (!gapLimitSeconds.ok) return { ok: false, message: gapLimitSeconds.message, exitCode: 2 };
        const pathname = "/api/v1/operator/usd-invoices";
        const call = await callOperatorApi({
          origin,
          method: "POST",
          pathname,
          cookie,
          body: {
            id: id.value,
            invoiceNumber: invoiceNumber.value,
            projectId: project,
            programmeKind: programme.value,
            funderName: funderName.value,
            funderUrl: funderUrl.value,
            amountCents: amountCents.value,
            gapLimitSeconds: gapLimitSeconds.value,
          },
        });
        if (!call.ok) return errorResultFromCall(call, pathname);
        return {
          ok: true,
          data: call.payload,
          lines: [`Issued USD invoice #${String(id.value)} (${invoiceNumber.value}) for ${project}: ${formatUsdCents(amountCents.value)}`],
        };
      }
      case "record-payment": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const paymentRef = requireNonEmpty(flags["payment-ref"], "--payment-ref", 256);
        if (!paymentRef.ok) return { ok: false, message: paymentRef.message, exitCode: 2 };
        const pathname = `/api/v1/operator/usd-invoices/${String(id.value)}/payment`;
        const call = await callOperatorApi({
          origin,
          method: "POST",
          pathname,
          cookie,
          body: { paymentRef: paymentRef.value },
        });
        if (!call.ok) return errorResultFromCall(call, pathname);
        const deadline = isRecord(call.payload) && typeof call.payload.fundingDeadlineAt === "string"
          ? call.payload.fundingDeadlineAt
          : "unknown";
        return {
          ok: true,
          data: call.payload,
          lines: [`Recorded off-chain USD payment for invoice #${String(id.value)} (funding deadline: ${deadline})`],
        };
      }
      case "link-funding": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const network = requireNonEmpty(flags.network, "--network", 64);
        if (!network.ok) return { ok: false, message: network.message, exitCode: 2 };
        const vault = requireNonEmpty(flags.vault, "--vault", 64);
        if (!vault.ok) return { ok: false, message: vault.message, exitCode: 2 };
        const txId = requireNonEmpty(flags["tx-id"], "--tx-id", 128);
        if (!txId.ok) return { ok: false, message: txId.message, exitCode: 2 };
        const eventIndex = parseNonNegativeInt(flags["event-index"], "--event-index");
        if (!eventIndex.ok) return { ok: false, message: eventIndex.message, exitCode: 2 };
        const pathname = `/api/v1/operator/usd-invoices/${String(id.value)}/vault-funding`;
        const call = await callOperatorApi({
          origin,
          method: "POST",
          pathname,
          cookie,
          body: {
            network: network.value,
            vault: vault.value,
            transactionId: txId.value,
            eventIndex: eventIndex.value,
          },
        });
        if (!call.ok) return errorResultFromCall(call, pathname);
        return {
          ok: true,
          data: call.payload,
          lines: [`Linked finalized deposit ${network.value}:${txId.value}:${String(eventIndex.value)} to USD invoice #${String(id.value)}`],
        };
      }
      case "request-refund": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const pathname = `/api/v1/operator/usd-invoices/${String(id.value)}/refund-request`;
        const call = await callOperatorApi({ origin, method: "POST", pathname, cookie, body: {} });
        if (!call.ok) return errorResultFromCall(call, pathname);
        return {
          ok: true,
          data: call.payload,
          lines: [`Requested refund for USD invoice #${String(id.value)} (vault funding permanently frozen)`],
        };
      }
      case "complete-refund": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const refundRef = requireNonEmpty(flags["refund-ref"], "--refund-ref", 256);
        if (!refundRef.ok) return { ok: false, message: refundRef.message, exitCode: 2 };
        const pathname = `/api/v1/operator/usd-invoices/${String(id.value)}/refund-complete`;
        const call = await callOperatorApi({
          origin,
          method: "POST",
          pathname,
          cookie,
          body: { refundRef: refundRef.value },
        });
        if (!call.ok) return errorResultFromCall(call, pathname);
        return {
          ok: true,
          data: call.payload,
          lines: [`Completed refund for USD invoice #${String(id.value)}`],
        };
      }
      case "void": {
        const id = parsePositiveInt(flags.id, "--id");
        if (!id.ok) return { ok: false, message: id.message, exitCode: 2 };
        const pathname = `/api/v1/operator/usd-invoices/${String(id.value)}/void`;
        const call = await callOperatorApi({ origin, method: "POST", pathname, cookie, body: {} });
        if (!call.ok) return errorResultFromCall(call, pathname);
        return {
          ok: true,
          data: call.payload,
          lines: [`Voided unpaid USD invoice #${String(id.value)}`],
        };
      }
      default: {
        const _exhaustive: never = action;
        return { ok: false, message: `Unsupported action: ${String(_exhaustive)}`, exitCode: 2 };
      }
    }
  },
});
