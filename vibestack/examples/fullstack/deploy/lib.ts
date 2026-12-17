import { type Server, parseState } from "../gen/server.ts";

export const MAX_EVENT_BODY_BYTES = 65_536;
export const MAX_SUBSCRIBERS = 128;
export const SAFE_ROOM = /^[a-zA-Z0-9._-]{1,64}$/;

export class CorruptStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CorruptStateError";
  }
}

export const isJsonContentType = (header: string | null): boolean => {
  const normalized = (header ?? "").trim().toLowerCase();
  return normalized === "application/json" || normalized.startsWith("application/json;");
};

export interface TodoMetaRow {
  readonly version: number;
  readonly todos: string;
}

export interface TodoLogRow {
  readonly client: string;
  readonly seq: number;
  readonly op: string;
  readonly ok: number;
}

export const parseTodoSqlStrict = (
  meta: TodoMetaRow | undefined,
  logRows: readonly TodoLogRow[],
): Server | undefined => {
  if (!meta) {
    if (logRows.length > 0) {
      throw new CorruptStateError("persisted todo_log rows exist without todo_meta");
    }
    return undefined;
  }
  for (const row of logRows) {
    if (row.ok !== 0 && row.ok !== 1) {
      throw new CorruptStateError("persisted todo_log ok value is not 0 or 1");
    }
  }
  let raw: unknown;
  try {
    raw = {
      version: meta.version,
      todos: JSON.parse(meta.todos) as unknown,
      log: logRows.map((row) => ({
        client: row.client,
        seq: row.seq,
        op: JSON.parse(row.op) as unknown,
        ok: row.ok === 1,
      })),
    };
  } catch {
    throw new CorruptStateError("persisted todo SQLite row contains invalid JSON");
  }
  const parsed = parseState(raw);
  if (parsed === undefined) {
    throw new CorruptStateError("persisted todo SQLite state failed validation");
  }
  return parsed;
};

export const parseLegacyTodoStrict = (rawLegacy: unknown): Server | undefined => {
  if (rawLegacy === undefined) return undefined;
  const parsed = parseState(rawLegacy);
  if (parsed === undefined) {
    throw new CorruptStateError("persisted legacy todo KV state failed validation");
  }
  return parsed;
};
