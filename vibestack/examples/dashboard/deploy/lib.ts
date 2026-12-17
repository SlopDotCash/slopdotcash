import * as Projects from "../gen/projects.ts";
import * as TrackerModel from "../gen/tracker.ts";

export const MAX_BODY_BYTES = 16_384;
export const SAFE_ROOM = /^[a-zA-Z0-9._-]{1,64}$/;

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
  readonly entries: readonly { readonly digest: Uint8Array; readonly sender: string }[];
}

let cachedTokens: ParsedTokenTable | undefined;

export const authenticateDashboardSender = async (
  rawTokens: string | undefined,
  authHeader: string | null,
): Promise<
  | { readonly ok: true; readonly by: string }
  | { readonly ok: false; readonly status: 401 | 500; readonly error: string }
> => {
  if (typeof rawTokens !== "string") {
    return { ok: false, status: 500, error: "SENDER_TOKENS is not configured" };
  }
  let table = cachedTokens?.raw === rawTokens ? cachedTokens : undefined;
  if (!table) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawTokens);
    } catch {
      return { ok: false, status: 500, error: "SENDER_TOKENS is not a JSON object from token to sender" };
    }
    if (!isRecord(parsed)) {
      return { ok: false, status: 500, error: "SENDER_TOKENS is not a JSON object from token to sender" };
    }
    const entries: { readonly digest: Uint8Array; readonly sender: string }[] = [];
    for (const [token, name] of Object.entries(parsed)) {
      const by = TrackerModel.parseSender(name);
      if (by === undefined || token.length === 0) {
        return { ok: false, status: 500, error: "SENDER_TOKENS is not a JSON object from token to sender" };
      }
      entries.push({ digest: await sha256(token), sender: by });
    }
    if (entries.length === 0) {
      return { ok: false, status: 500, error: "SENDER_TOKENS is not a JSON object from token to sender" };
    }
    table = { raw: rawTokens, entries };
    cachedTokens = table;
  }
  const token = /^Bearer (\S+)$/i.exec(authHeader ?? "")?.[1];
  if (token === undefined) {
    return { ok: false, status: 401, error: "sign in with Authorization: Bearer <token>" };
  }
  const candidate = await sha256(token);
  let matched: string | undefined;
  for (const entry of table.entries) {
    if (equalDigest(entry.digest, candidate)) {
      matched = entry.sender;
    }
  }
  if (matched === undefined) {
    return { ok: false, status: 401, error: "sign in with Authorization: Bearer <token>" };
  }
  return { ok: true, by: matched };
};

const SHEET_TRACKER_EVENTS = new Set<TrackerModel.Event["type"]>([
  "handAddOwner",
  "handAddParent",
  "handAddRelated",
  "handDeleteTask",
  "handDeleteOwner",
]);

export const authorizeProjectsEvent = (
  tracker: TrackerModel.Tracker,
  event: Projects.Event,
  by: string,
): string | undefined => {
  if (event.type === "handSetChannel") {
    return by === "sheet" ? undefined : `${by} may not ${event.type} on projects`;
  }
  if (!TrackerModel.isMember(tracker, by)) {
    return `${by} may not ${event.type} on projects`;
  }
  return undefined;
};

export const authorizeTrackerEvent = (
  event: TrackerModel.Event,
  by: string,
): string | undefined => {
  if (event.type === "tick") {
    return by === "clock" ? undefined : `${by} may not tick`;
  }
  if (event.type === "notify") {
    return by === "notifier" ? undefined : `${by} may not notify`;
  }
  if (SHEET_TRACKER_EVENTS.has(event.type)) {
    return by === "sheet" ? undefined : `${by} may not ${event.type}`;
  }
  return undefined;
};

export interface TrackerMetaRow {
  readonly tasks: string;
  readonly owners: string;
  readonly last_id: number;
  readonly now: number;
  readonly last: string;
}

export const parseTrackerSqlStrict = (
  meta: TrackerMetaRow | undefined,
  sentRows: readonly { readonly note: string }[],
): TrackerModel.Tracker | undefined => {
  if (!meta) {
    if (sentRows.length > 0) {
      throw new CorruptStateError("persisted tracker_sent rows exist without tracker_meta");
    }
    return undefined;
  }
  let tasks: unknown;
  let owners: unknown;
  const sent: unknown[] = [];
  try {
    tasks = JSON.parse(meta.tasks);
    owners = JSON.parse(meta.owners);
    for (const row of sentRows) {
      sent.push(JSON.parse(row.note));
    }
  } catch {
    throw new CorruptStateError("persisted tracker SQLite row contains invalid JSON");
  }
  const parsed = TrackerModel.parseState({
    tasks,
    owners,
    lastId: meta.last_id,
    now: meta.now,
    sent,
    last: meta.last,
  });
  if (parsed === undefined) {
    throw new CorruptStateError("persisted tracker SQLite state failed validation");
  }
  return parsed;
};

export const parseProjectsSqlStrict = (
  row: { readonly state: string } | undefined,
): Projects.Registry | undefined => {
  if (!row) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(row.state);
  } catch {
    throw new CorruptStateError("persisted projects SQLite row contains invalid JSON");
  }
  const parsed = Projects.parseState(raw);
  if (parsed === undefined) {
    throw new CorruptStateError("persisted projects SQLite state failed validation");
  }
  return parsed;
};

export const parseLegacyDashboardStrict = (
  rawTracker: unknown,
  rawProjects: unknown,
): { readonly tracker?: TrackerModel.Tracker; readonly projects?: Projects.Registry } => {
  let tracker: TrackerModel.Tracker | undefined;
  if (rawTracker !== undefined) {
    tracker = TrackerModel.parseState(rawTracker);
    if (tracker === undefined) {
      throw new CorruptStateError("persisted legacy tracker KV state failed validation");
    }
  }
  let projects: Projects.Registry | undefined;
  if (rawProjects !== undefined) {
    projects = Projects.parseState(rawProjects);
    if (projects === undefined) {
      throw new CorruptStateError("persisted legacy projects KV state failed validation");
    }
  }
  return { tracker, projects };
};
