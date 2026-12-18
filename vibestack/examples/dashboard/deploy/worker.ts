import { DurableObject } from "cloudflare:workers";
import * as Projects from "../gen/projects.ts";
import * as TrackerModel from "../gen/tracker.ts";
import type { DashboardWorkerEnv } from "../alchemy.run.ts";
import {
  CorruptStateError,
  MAX_BODY_BYTES,
  SAFE_ROOM,
  type TrackerMetaRow,
  authenticateDashboardSender,
  authorizeProjectsEvent,
  authorizeTrackerEvent,
  isJsonContentType,
  isRecord,
  parseLegacyDashboardStrict,
  parseProjectsSqlStrict,
  parseTrackerSqlStrict,
} from "./lib.ts";

interface DashboardState {
  readonly tracker: TrackerModel.Tracker;
  readonly projects: Projects.Registry;
}

type EventResult =
  | {
      readonly ok: true;
      readonly target: "tracker";
      readonly tracker: TrackerModel.Tracker;
      readonly out: readonly TrackerModel.Note[];
    }
  | {
      readonly ok: true;
      readonly target: "projects";
      readonly projects: Projects.Registry;
    }
  | {
      readonly ok: false;
      readonly status: 400 | 403 | 409;
      readonly error: string;
    };

const SMOKE_TTL_MS = 60_000;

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

const htmlHeaders = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "public, max-age=300",
  ...securityHeaders,
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: jsonHeaders });

const inspectorHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Vibestack Dashboard Example</title>
    <style>
      :root { color-scheme: light dark; }
      body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
      code { font-family: ui-monospace, monospace; }
    </style>
  </head>
  <body>
    <h1>Vibestack Dashboard Example</h1>
    <p>Verified task tracker and project registry running on Cloudflare Workers + SQLite Durable Objects via Alchemy.</p>
    <ul>
      <li><code>GET /api/health</code></li>
      <li><code>GET /api/state</code> with <code>Authorization: Bearer &lt;token&gt;</code></li>
      <li><code>POST /api/events</code> with <code>Authorization: Bearer &lt;token&gt;</code> (the token names the sender) and <code>{"event":{"type":"create"}}</code> or <code>{"target":"projects","event":{"type":"connect","key":"p1","sheet":"s1","channel":"c1"}}</code></li>
    </ul>
  </body>
</html>`;

const readJsonBounded = async (
  request: Request,
  maxBytes: number,
): Promise<{ readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly status: 400 | 413; readonly error: string }> => {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, status: 413, error: "request body too large" };
    }
  }
  if (!request.body) {
    return { ok: false, status: 400, error: "invalid JSON body" };
  }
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
        return { ok: false, status: 413, error: "request body too large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "invalid JSON body" };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(merged)) as unknown };
  } catch {
    return { ok: false, status: 400, error: "invalid JSON body" };
  }
};

export class TrackerDO extends DurableObject {
  private cache?: DashboardState;
  private tablesReady = false;

  private hasTables(): boolean {
    if (this.tablesReady) return true;
    const found = this.ctx.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('tracker_meta', 'tracker_sent', 'projects_meta')",
      )
      .toArray();
    if (found.length === 3) {
      this.tablesReady = true;
      return true;
    }
    return false;
  }

  private ensureTables(): void {
    if (this.tablesReady) return;
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS tracker_meta (id INTEGER PRIMARY KEY CHECK (id = 1), tasks TEXT NOT NULL, owners TEXT NOT NULL, last_id INTEGER NOT NULL, now INTEGER NOT NULL, last TEXT NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS tracker_sent (idx INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS projects_meta (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL)",
    );
    this.tablesReady = true;
  }

  private writeTrackerMeta(tracker: TrackerModel.Tracker): void {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO tracker_meta (id, tasks, owners, last_id, now, last) VALUES (1, ?, ?, ?, ?, ?)",
      JSON.stringify(tracker.tasks),
      JSON.stringify(tracker.owners),
      tracker.lastId,
      tracker.now,
      tracker.last,
    );
  }

  private writeProjectsMeta(projects: Projects.Registry): void {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO projects_meta (id, state) VALUES (1, ?)",
      JSON.stringify(projects),
    );
  }

  private ensureLoaded(createIfMissing: boolean): DashboardState {
    if (this.cache) return this.cache;
    const tablesExist = this.hasTables();
    const rawLegacyTracker = this.ctx.storage.kv.get<unknown>("tracker");
    const rawLegacyProjects = this.ctx.storage.kv.get<unknown>("projects");
    const hasLegacy = rawLegacyTracker !== undefined || rawLegacyProjects !== undefined;
    if (!tablesExist && !hasLegacy) {
      if (!createIfMissing) {
        return { tracker: TrackerModel.initial, projects: Projects.initial };
      }
      this.ensureTables();
      this.cache = { tracker: TrackerModel.initial, projects: Projects.initial };
      return this.cache;
    }
    if (createIfMissing || hasLegacy) {
      this.ensureTables();
    }
    const metaRow = tablesExist
      ? this.ctx.storage.sql
          .exec<TrackerMetaRow>("SELECT tasks, owners, last_id, now, last FROM tracker_meta WHERE id = 1")
          .toArray()[0]
      : undefined;
    const sentRows = tablesExist
      ? this.ctx.storage.sql
          .exec<{ note: string }>("SELECT note FROM tracker_sent ORDER BY idx ASC")
          .toArray()
      : [];
    const projectsRow = tablesExist
      ? this.ctx.storage.sql
          .exec<{ state: string }>("SELECT state FROM projects_meta WHERE id = 1")
          .toArray()[0]
      : undefined;

    let tracker = parseTrackerSqlStrict(metaRow, sentRows);
    let projects = parseProjectsSqlStrict(projectsRow);

    if (hasLegacy) {
      const legacy = parseLegacyDashboardStrict(rawLegacyTracker, rawLegacyProjects);
      this.ctx.storage.transactionSync(() => {
        if (tracker === undefined && legacy.tracker !== undefined) {
          this.writeTrackerMeta(legacy.tracker);
          for (const note of legacy.tracker.sent) {
            this.ctx.storage.sql.exec("INSERT INTO tracker_sent (note) VALUES (?)", JSON.stringify(note));
          }
          tracker = legacy.tracker;
        }
        if (projects === undefined && legacy.projects !== undefined) {
          this.writeProjectsMeta(legacy.projects);
          projects = legacy.projects;
        }
        if (rawLegacyTracker !== undefined) this.ctx.storage.kv.delete("tracker");
        if (rawLegacyProjects !== undefined) this.ctx.storage.kv.delete("projects");
      });
    }

    this.cache = {
      tracker: tracker ?? TrackerModel.initial,
      projects: projects ?? Projects.initial,
    };
    return this.cache;
  }

  async getState(): Promise<DashboardState> {
    return this.ensureLoaded(false);
  }

  async purgeSmoke(): Promise<void> {
    this.cache = undefined;
    this.tablesReady = false;
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    this.cache = undefined;
    this.tablesReady = false;
    await this.ctx.storage.deleteAll();
  }

  async applyEvent(room: string, payload: unknown, by: string): Promise<EventResult> {
    if (!isRecord(payload)) {
      return { ok: false, status: 400, error: "body must be a JSON object" };
    }
    const target = payload.target === undefined ? "tracker" : payload.target;
    if (room.startsWith("smoke-")) {
      await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS);
    }
    const current = this.ensureLoaded(true);
    if (target === "projects") {
      const event = Projects.parseEvent(payload.event);
      if (event === undefined) {
        return { ok: false, status: 400, error: "not a well-formed projects event" };
      }
      const forbidden = authorizeProjectsEvent(current.tracker, event, by);
      if (forbidden !== undefined) {
        return { ok: false, status: 403, error: forbidden };
      }
      if (!Projects.enabled(current.projects, event)) {
        return { ok: false, status: 409, error: `${event.type} is not allowed for projects` };
      }
      const next = Projects.step(current.projects, event);
      try {
        this.ctx.storage.transactionSync(() => {
          this.writeProjectsMeta(next);
        });
        if (room.startsWith("smoke-")) {
          await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS);
        }
      } catch (error) {
        this.cache = undefined;
        throw error;
      }
      this.cache = { tracker: current.tracker, projects: next };
      return { ok: true, target: "projects", projects: next };
    }
    if (target !== "tracker") {
      return { ok: false, status: 400, error: "target must be tracker or projects" };
    }
    const event = TrackerModel.parseEvent(payload.event);
    if (event === undefined) {
      return { ok: false, status: 400, error: "not a well-formed tracker event" };
    }
    const forbidden = authorizeTrackerEvent(event, by);
    if (forbidden !== undefined) {
      return { ok: false, status: 403, error: forbidden };
    }
    if (!TrackerModel.enabled(current.tracker, event, by)) {
      return { ok: false, status: 409, error: `${event.type} is not allowed` };
    }
    const notified = TrackerModel.step(current.tracker, event, by);
    try {
      this.ctx.storage.transactionSync(() => {
        this.writeTrackerMeta(notified.state);
        for (const note of notified.out) {
          this.ctx.storage.sql.exec("INSERT INTO tracker_sent (note) VALUES (?)", JSON.stringify(note));
        }
      });
      if (room.startsWith("smoke-")) {
        await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS);
      }
    } catch (error) {
      this.cache = undefined;
      throw error;
    }
    this.cache = { tracker: notified.state, projects: current.projects };
    return { ok: true, target: "tracker", tracker: notified.state, out: notified.out };
  }
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/") {
        return new Response(inspectorHtml, { headers: htmlHeaders });
      }
      if (request.method === "GET" && url.pathname === "/api/health") {
        return jsonResponse({ ok: true, example: "dashboard" });
      }
      const room = url.searchParams.get("room") ?? "default";
      if (!SAFE_ROOM.test(room)) {
        return jsonResponse({ ok: false, error: "invalid room" }, 400);
      }
      if (request.method === "GET" && url.pathname === "/api/state") {
        const auth = await authenticateDashboardSender(env.SENDER_TOKENS, request.headers.get("authorization"));
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }
        return jsonResponse(await env.TRACKER.getByName(room).getState());
      }
      if (request.method === "DELETE" && url.pathname === "/api/state") {
        const auth = await authenticateDashboardSender(env.SENDER_TOKENS, request.headers.get("authorization"));
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }
        if (!room.startsWith("smoke-")) {
          return jsonResponse({ ok: false, error: "only smoke rooms may be deleted" }, 403);
        }
        await env.TRACKER.getByName(room).purgeSmoke();
        return jsonResponse({ ok: true, purged: room });
      }
      if (request.method === "POST" && url.pathname === "/api/events") {
        const auth = await authenticateDashboardSender(env.SENDER_TOKENS, request.headers.get("authorization"));
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }
        if (!isJsonContentType(request.headers.get("content-type"))) {
          return jsonResponse({ ok: false, error: "send application/json" }, 415);
        }
        const parsed = await readJsonBounded(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
        }
        const body = parsed.data;
        if (isRecord(body) && Object.hasOwn(body, "by")) {
          return jsonResponse({ ok: false, error: "the sender comes from sign-in, not from the body" }, 400);
        }
        const result = await env.TRACKER.getByName(room).applyEvent(room, body, auth.by);
        if (!result.ok) {
          return jsonResponse({ ok: false, error: result.error }, result.status);
        }
        return jsonResponse(result);
      }
      return jsonResponse({ error: "not found" }, 404);
    } catch (error) {
      if (error instanceof CorruptStateError) {
        return jsonResponse({ ok: false, error: "corrupt persisted state" }, 500);
      }
      return jsonResponse({ ok: false, error: "internal server error" }, 500);
    }
  },
} satisfies ExportedHandler<DashboardWorkerEnv>;
