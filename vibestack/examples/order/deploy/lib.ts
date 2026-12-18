import {
  type Event,
  type Role,
  instances,
  parseEvent,
  parseSender,
} from "../gen/index.ts";
import type { Sent } from "../src/ledger.ts";

export const MAX_BODY_BYTES = 16_384;
export const SAFE_ID = /^[a-zA-Z0-9._-]{1,64}$/;

export class CorruptStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CorruptStateError";
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isJsonContentType = (header: string | null): boolean => {
  const normalized = (header ?? "").trim().toLowerCase();
  return normalized === "application/json" || normalized.startsWith("application/json;");
};

const encoder = new TextEncoder();

const sha256 = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));

const equalDigest = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
};

interface ParsedTokenTable {
  readonly raw: string;
  readonly entries: readonly { readonly digest: Uint8Array; readonly role: Role }[];
}

let cachedTokens: ParsedTokenTable | undefined;

export const authenticateOrderSender = async (
  rawTokens: string | undefined,
  authHeader: string | null,
): Promise<{ readonly ok: true; readonly role: Role } | { readonly ok: false; readonly status: 401 | 500; readonly error: string }> => {
  if (typeof rawTokens !== "string") {
    return { ok: false, status: 500, error: "SENDER_TOKENS is not configured" };
  }
  let table = cachedTokens?.raw === rawTokens ? cachedTokens : undefined;
  if (!table) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawTokens);
    } catch {
      return { ok: false, status: 500, error: "SENDER_TOKENS is not valid JSON" };
    }
    if (!isRecord(parsed)) {
      return { ok: false, status: 500, error: "SENDER_TOKENS must be a JSON object" };
    }
    const entries: { readonly digest: Uint8Array; readonly role: Role }[] = [];
    for (const [token, name] of Object.entries(parsed)) {
      const role = parseSender(name);
      if (role === undefined || token.length === 0) {
        return { ok: false, status: 500, error: "SENDER_TOKENS contains an invalid entry" };
      }
      entries.push({ digest: await sha256(token), role });
    }
    table = { raw: rawTokens, entries };
    cachedTokens = table;
  }
  const token = /^Bearer (\S+)$/i.exec(authHeader ?? "")?.[1];
  if (token === undefined) {
    return { ok: false, status: 401, error: "sign in: send Authorization: Bearer <token>" };
  }
  const candidate = await sha256(token);
  let matched: Role | undefined;
  for (const entry of table.entries) {
    if (equalDigest(entry.digest, candidate)) {
      matched = entry.role;
    }
  }
  if (matched === undefined) {
    return { ok: false, status: 401, error: "sign in: send Authorization: Bearer <token>" };
  }
  return { ok: true, role: matched };
};

export const parseStoredOrderLogStrict = (raw: unknown): Sent[] => {
  if (!Array.isArray(raw)) {
    throw new CorruptStateError("persisted legacy order log is not an array");
  }
  const valid: Sent[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      throw new CorruptStateError("persisted legacy order entry is not an object");
    }
    const event = parseEvent(item.event);
    const by = parseSender(item.by);
    if (event === undefined || by === undefined) {
      throw new CorruptStateError("persisted legacy order entry failed validation");
    }
    valid.push({ event, by });
  }
  return valid;
};

export const parseOrderEventRowsStrict = (
  rows: readonly { readonly event: string; readonly by_role: string }[],
): Sent[] => {
  const log: Sent[] = [];
  for (const row of rows) {
    let rawEvent: unknown;
    try {
      rawEvent = JSON.parse(row.event);
    } catch {
      throw new CorruptStateError("persisted order_events row contains invalid JSON");
    }
    const event = parseEvent(rawEvent);
    const by = parseSender(row.by_role);
    if (event === undefined || by === undefined) {
      throw new CorruptStateError("persisted order_events row failed validation");
    }
    log.push({ event, by });
  }
  return log;
};

export type Endpoint = (typeof instances.Endpoint)[number];

export type OrderRoute =
  | { readonly kind: "ok"; readonly id: string; readonly endpoint: Endpoint }
  | { readonly kind: "invalid" }
  | { readonly kind: "other method"; readonly allowed: readonly string[] }
  | { readonly kind: "none" };

export const parseOrderPath = (method: string, pathname: string): OrderRoute => {
  const allowed: string[] = [];
  for (const endpoint of instances.Endpoint) {
    const parts = endpoint.path.split(":id");
    if (parts.length !== 2) continue;
    const [before, after] = parts as [string, string];
    if (!pathname.startsWith(before) || !pathname.endsWith(after) || pathname.length <= before.length + after.length) continue;
    const raw = pathname.slice(before.length, pathname.length - after.length);
    if (raw.includes("/")) continue;
    const upper = endpoint.method.toUpperCase();
    let id: string;
    try {
      id = decodeURIComponent(raw);
    } catch {
      if (upper === method) return { kind: "invalid" };
      if (!allowed.includes(upper)) allowed.push(upper);
      continue;
    }
    if (!SAFE_ID.test(id)) {
      if (upper === method) return { kind: "invalid" };
      if (!allowed.includes(upper)) allowed.push(upper);
      continue;
    }
    if (upper === method) return { kind: "ok", id, endpoint };
    if (!allowed.includes(upper)) allowed.push(upper);
  }
  return allowed.length > 0 ? { kind: "other method", allowed } : { kind: "none" };
};

export type { Event };
