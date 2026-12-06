import { DurableObject } from "cloudflare:workers";
import {
  type Event,
  type Server,
  acceptedAs,
  enabled,
  eventsRoute,
  initial,
  instances,
  parseEvent,
  snapshotRoute,
  step,
  streamRoute,
} from "../gen/server.ts";
import type { Todo } from "../gen/todo.ts";
import type { FullstackWorkerEnv } from "../alchemy.run.ts";
import {
  CorruptStateError,
  MAX_EVENT_BODY_BYTES,
  MAX_SUBSCRIBERS,
  SAFE_ROOM,
  type TodoLogRow,
  type TodoMetaRow,
  isJsonContentType,
  parseLegacyTodoStrict,
  parseTodoSqlStrict,
} from "./lib.ts";

interface Snapshot {
  readonly version: number;
  readonly todos: readonly Todo[];
}

interface Answer {
  readonly ok: boolean;
  readonly seq: number;
  readonly version: number;
  readonly todos: readonly Todo[];
}

const SMOKE_TTL_MS = 60_000;
const encoder = new TextEncoder();

const securityHeaders = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
};

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  ...securityHeaders,
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: jsonHeaders });

const snapshotOf = (state: Server): Snapshot => ({
  version: state.version,
  todos: state.todos,
});

const sseFrame = (snapshot: Snapshot): Uint8Array =>
  encoder.encode(`data: ${JSON.stringify(snapshot)}\n\n`);

const readTextBounded = async (
  request: Request,
  maxBytes: number,
): Promise<{ readonly ok: true; readonly text: string } | { readonly ok: false; readonly status: 400 | 413 }> => {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, status: 413 };
    }
  }
  if (!request.body) return { ok: false, status: 400 };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400 };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
};

export class TodoRoom extends DurableObject {
  private readonly subscribers = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  private cache?: Server;
  private tablesReady = false;

  private hasTables(): boolean {
    if (this.tablesReady) return true;
    const found = this.ctx.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('todo_meta', 'todo_log')")
      .toArray();
    if (found.length === 2) {
      this.tablesReady = true;
      return true;
    }
    return false;
  }

  private ensureTables(): void {
    if (this.tablesReady) return;
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS todo_meta (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, todos TEXT NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS todo_log (idx INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, seq INTEGER NOT NULL, op TEXT NOT NULL, ok INTEGER NOT NULL)",
    );
    this.tablesReady = true;
  }

  private ensureLoaded(createIfMissing: boolean): Server {
    if (this.cache) return this.cache;
    const tablesExist = this.hasTables();
    const rawLegacy = this.ctx.storage.kv.get<unknown>("server");
    if (!tablesExist && rawLegacy === undefined) {
      if (!createIfMissing) return initial;
      this.ensureTables();
      this.cache = initial;
      return initial;
    }
    if (createIfMissing || rawLegacy !== undefined) {
      this.ensureTables();
    }
    const meta = tablesExist
      ? this.ctx.storage.sql
          .exec<TodoMetaRow>("SELECT version, todos FROM todo_meta WHERE id = 1")
          .toArray()[0]
      : undefined;
    const logRows = tablesExist
      ? this.ctx.storage.sql
          .exec<TodoLogRow>("SELECT client, seq, op, ok FROM todo_log ORDER BY idx ASC")
          .toArray()
      : [];
    const loaded = parseTodoSqlStrict(meta, logRows);
    if (rawLegacy !== undefined) {
      const legacy = parseLegacyTodoStrict(rawLegacy);
      this.ctx.storage.transactionSync(() => {
        if (loaded === undefined && legacy !== undefined) {
          this.ctx.storage.sql.exec(
            "INSERT OR REPLACE INTO todo_meta (id, version, todos) VALUES (1, ?, ?)",
            legacy.version,
            JSON.stringify(legacy.todos),
          );
          for (const entry of legacy.log) {
            this.ctx.storage.sql.exec(
              "INSERT INTO todo_log (client, seq, op, ok) VALUES (?, ?, ?, ?)",
              entry.client,
              entry.seq,
              JSON.stringify(entry.op),
              entry.ok ? 1 : 0,
            );
          }
        }
        this.ctx.storage.kv.delete("server");
      });
      if (loaded === undefined && legacy !== undefined) {
        this.cache = legacy;
        return legacy;
      }
    }
    this.cache = loaded ?? initial;
    return this.cache;
  }

  private broadcast(snapshot: Snapshot): void {
    const frame = sseFrame(snapshot);
    for (const writer of [...this.subscribers]) {
      if ((writer.desiredSize ?? 0) <= 0) {
        this.subscribers.delete(writer);
        void writer.abort().catch(() => undefined);
        continue;
      }
      void writer.write(frame).catch(() => {
        this.subscribers.delete(writer);
      });
    }
  }

  async alarm(): Promise<void> {
    this.cache = undefined;
    this.tablesReady = false;
    for (const writer of [...this.subscribers]) {
      this.subscribers.delete(writer);
      void writer.close().catch(() => undefined);
    }
    await this.ctx.storage.deleteAll();
  }

  private async handleEvent(room: string, event: Event): Promise<Answer> {
    const current = this.ensureLoaded(true);
    const next = enabled(current, event) ? step(current, event) : current;
    if (next !== current) {
      const appended = next.log.slice(current.log.length);
      const shouldWriteMeta = next.version !== current.version || current.log.length === 0;
      try {
        this.ctx.storage.transactionSync(() => {
          if (shouldWriteMeta) {
            this.ctx.storage.sql.exec(
              "INSERT OR REPLACE INTO todo_meta (id, version, todos) VALUES (1, ?, ?)",
              next.version,
              JSON.stringify(next.todos),
            );
          }
          for (const entry of appended) {
            this.ctx.storage.sql.exec(
              "INSERT INTO todo_log (client, seq, op, ok) VALUES (?, ?, ?, ?)",
              entry.client,
              entry.seq,
              JSON.stringify(entry.op),
              entry.ok ? 1 : 0,
            );
          }
        });
        if (room.startsWith("smoke-")) {
          await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS);
        }
      } catch (error) {
        this.cache = undefined;
        throw error;
      }
      this.cache = next;
    }
    const snap = snapshotOf(next);
    if (next.version !== current.version) {
      this.broadcast(snap);
    }
    return {
      ok: acceptedAs(next, event.client, event.seq, event.op),
      seq: event.seq,
      version: snap.version,
      todos: snap.todos,
    };
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const room = url.searchParams.get("room") ?? "default";
      if (request.method === "DELETE" && url.pathname === "/api/smoke") {
        if (!room.startsWith("smoke-")) {
          return jsonResponse({ error: "only smoke rooms may be deleted" }, 403);
        }
        await this.alarm();
        return jsonResponse({ ok: true, purged: room });
      }
      if (request.method === "GET" && url.pathname === "/api/health") {
        const state = this.ensureLoaded(false);
        return jsonResponse({ ok: true, example: "fullstack", version: state.version });
      }
      if (request.method === "GET" && url.pathname === snapshotRoute.path) {
        return jsonResponse(snapshotOf(this.ensureLoaded(false)));
      }
      if (request.method === "GET" && url.pathname === streamRoute.path) {
        if (this.subscribers.size >= MAX_SUBSCRIBERS) {
          return jsonResponse({ error: "too many subscribers" }, 503);
        }
        const initialSnap = snapshotOf(this.ensureLoaded(false));
        const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(
          undefined,
          { highWaterMark: 16 },
          { highWaterMark: 16 },
        );
        const writer = writable.getWriter();
        this.subscribers.add(writer);
        void writer.closed.catch(() => undefined).finally(() => {
          this.subscribers.delete(writer);
        });
        void writer.write(sseFrame(initialSnap)).catch(() => {
          this.subscribers.delete(writer);
        });
        request.signal.addEventListener(
          "abort",
          () => {
            this.subscribers.delete(writer);
            void writer.close().catch(() => undefined);
          },
          { once: true },
        );
        return new Response(readable, {
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-store",
            connection: "keep-alive",
            ...securityHeaders,
          },
        });
      }
      if (request.method === "POST" && url.pathname === eventsRoute.path) {
        if (!isJsonContentType(request.headers.get("content-type"))) {
          return jsonResponse({ error: "send application/json" }, 415);
        }
        const raw = await readTextBounded(request, MAX_EVENT_BODY_BYTES);
        if (!raw.ok) {
          return jsonResponse({ error: "not a well-formed request" }, raw.status === 413 ? 413 : 400);
        }
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(raw.text);
        } catch {
          return jsonResponse({ error: "not a well-formed request" }, 400);
        }
        const event = parseEvent(parsedJson);
        if (event === undefined) {
          return jsonResponse({ error: "not a well-formed request" }, 400);
        }
        return jsonResponse(await this.handleEvent(room, event));
      }
      return jsonResponse({ error: "not found" }, 404);
    } catch (error) {
      if (error instanceof CorruptStateError) {
        return jsonResponse({ error: "corrupt persisted state" }, 500);
      }
      return jsonResponse({ error: "internal server error" }, 500);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.pathname === "/api/health" ||
      url.pathname === "/api/smoke" ||
      instances.Endpoint.some((endpoint) => endpoint.path === url.pathname)
    ) {
      const room = url.searchParams.get("room") ?? "default";
      if (!SAFE_ROOM.test(room)) {
        return jsonResponse({ error: "invalid room" }, 400);
      }
      return env.ROOM.getByName(room).fetch(request);
    }
    if (url.pathname.startsWith("/api/")) return jsonResponse({ error: "not found" }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<FullstackWorkerEnv>;
