import { DurableObject } from "cloudflare:workers";
import {
  type Event,
  type Order,
  type Role,
  enabled,
  initial,
  parseEvent,
  step,
} from "../gen/index.ts";
import { type Sent, balance, replay } from "../src/ledger.ts";
import type { OrderWorkerEnv } from "../alchemy.run.ts";
import {
  CorruptStateError,
  MAX_BODY_BYTES,
  SAFE_ID,
  authenticateOrderSender,
  isJsonContentType,
  isRecord,
  parseOrderEventRowsStrict,
  parseOrderPath,
  parseStoredOrderLogStrict,
} from "./lib.ts";

interface OrderSnapshot {
  readonly id: string;
  readonly order: Order;
  readonly balance: number;
  readonly log: readonly Sent[];
}

type DispatchResult =
  | { readonly ok: true; readonly snapshot: OrderSnapshot }
  | { readonly ok: false; readonly error: string; readonly snapshot: OrderSnapshot };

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

const jsonResponse = (body: unknown, status = 200, extraHeaders?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...extraHeaders } });

const inspectorHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Vibestack Order Example</title>
    <style>
      :root { color-scheme: light dark; }
      body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
      code { font-family: ui-monospace, monospace; }
    </style>
  </head>
  <body>
    <h1>Vibestack Order Example</h1>
    <p>Verified order state machine running on Cloudflare Workers + SQLite Durable Objects via Alchemy.</p>
    <ul>
      <li><code>GET /api/health</code></li>
      <li><code>GET /api/orders/:id</code></li>
      <li><code>POST /api/orders/:id/addItem</code> with <code>Authorization: Bearer &lt;token&gt;</code> and <code>{"qty":2}</code>, and one route like it for each step of an order; the token says who sends it, and each route is sent as the spec says</li>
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

export class OrderBookDO extends DurableObject {
  private cache?: { order: Order; log: Sent[] };
  private tableReady = false;

  private hasEventsTable(): boolean {
    if (this.tableReady) return true;
    const found = this.ctx.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'order_events'")
      .toArray();
    if (found.length > 0) {
      this.tableReady = true;
      return true;
    }
    return false;
  }

  private ensureTable(): void {
    if (this.tableReady) return;
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS order_events (seq INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT NOT NULL, by_role TEXT NOT NULL)",
    );
    this.tableReady = true;
  }

  private ensureLoaded(createIfMissing: boolean): { order: Order; log: Sent[] } {
    if (this.cache) return this.cache;
    const tableExists = this.hasEventsTable();
    const rawLegacy = this.ctx.storage.kv.get<unknown>("log");
    if (!tableExists && rawLegacy === undefined) {
      if (!createIfMissing) {
        return { order: initial, log: [] };
      }
      this.ensureTable();
      this.cache = { order: initial, log: [] };
      return this.cache;
    }
    if (createIfMissing || rawLegacy !== undefined) {
      this.ensureTable();
    }
    const rows = tableExists
      ? this.ctx.storage.sql
          .exec<{ event: string; by_role: string }>("SELECT event, by_role FROM order_events ORDER BY seq ASC")
          .toArray()
      : [];
    const log = parseOrderEventRowsStrict(rows);
    if (rawLegacy !== undefined) {
      const legacy = parseStoredOrderLogStrict(rawLegacy);
      this.ctx.storage.transactionSync(() => {
        if (log.length === 0) {
          for (const entry of legacy) {
            this.ctx.storage.sql.exec(
              "INSERT INTO order_events (event, by_role) VALUES (?, ?)",
              JSON.stringify(entry.event),
              entry.by,
            );
          }
        }
        this.ctx.storage.kv.delete("log");
      });
      if (log.length === 0) {
        log.push(...legacy);
      }
    }
    this.cache = { order: replay(log), log };
    return this.cache;
  }

  private snapshotOf(id: string, order: Order, log: readonly Sent[]): OrderSnapshot {
    return { id, order, balance: balance(order), log };
  }

  async getSnapshot(id: string): Promise<OrderSnapshot> {
    const current = this.ensureLoaded(false);
    return this.snapshotOf(id, current.order, current.log);
  }

  async purgeSmoke(): Promise<void> {
    this.cache = undefined;
    this.tableReady = false;
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    this.cache = undefined;
    this.tableReady = false;
    await this.ctx.storage.deleteAll();
  }

  async dispatch(id: string, event: Event, by: Role): Promise<DispatchResult> {
    const current = this.ensureLoaded(true);
    if (!enabled(current.order, event, by)) {
      return {
        ok: false,
        error: `${event.type} is not allowed for a ${current.order.status} order`,
        snapshot: this.snapshotOf(id, current.order, current.log),
      };
    }
    const nextOrder = step(current.order, event, by);
    try {
      this.ctx.storage.sql.exec(
        "INSERT INTO order_events (event, by_role) VALUES (?, ?)",
        JSON.stringify(event),
        by,
      );
      if (id.startsWith("smoke-")) {
        // The event is already persisted; a failed alarm only leaves the smoke order to be purged by hand.
        await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS).catch(() => undefined);
      }
    } catch (error) {
      this.cache = undefined;
      throw error;
    }
    const nextLog: Sent[] = [...current.log, { event, by }];
    this.cache = { order: nextOrder, log: nextLog };
    return { ok: true, snapshot: this.snapshotOf(id, nextOrder, nextLog) };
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
        return jsonResponse({ ok: true, example: "order" });
      }
      if (request.method === "DELETE" && url.pathname.startsWith("/api/orders/")) {
        const raw = url.pathname.slice("/api/orders/".length);
        if (raw.includes("/")) return jsonResponse({ error: "not found" }, 404);
        let id: string;
        try {
          id = decodeURIComponent(raw);
        } catch {
          return jsonResponse({ ok: false, error: "invalid order id" }, 400);
        }
        if (!SAFE_ID.test(id) || !id.startsWith("smoke-")) {
          return jsonResponse({ ok: false, error: "only smoke orders may be deleted" }, 403);
        }
        const auth = await authenticateOrderSender(env.SENDER_TOKENS, request.headers.get("authorization"));
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }
        await env.ORDER_BOOK.getByName(id).purgeSmoke();
        return jsonResponse({ ok: true, purged: id });
      }
      const route = parseOrderPath(request.method, url.pathname);
      if (route.kind === "invalid") {
        return jsonResponse({ ok: false, error: "invalid order id" }, 400);
      }
      if (route.kind === "other method") {
        return jsonResponse({ error: "method not allowed" }, 405, { allow: route.allowed.join(", ") });
      }
      if (route.kind === "none") {
        return jsonResponse({ error: "not found" }, 404);
      }
      const { id, endpoint } = route;
      const stub = env.ORDER_BOOK.getByName(id);
      if (endpoint.method === "Get") {
        return jsonResponse(await stub.getSnapshot(id));
      }
      const auth = await authenticateOrderSender(env.SENDER_TOKENS, request.headers.get("authorization"));
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status);
      }
      if (auth.role !== endpoint.as) {
        return jsonResponse({ ok: false, error: `${endpoint.path} is sent as ${endpoint.as}` }, 403);
      }
      if (!isJsonContentType(request.headers.get("content-type"))) {
        return jsonResponse({ ok: false, error: "send application/json" }, 415);
      }
      const parsed = await readJsonBounded(request, MAX_BODY_BYTES);
      if (!parsed.ok) {
        return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
      }
      const body = parsed.data;
      if (!isRecord(body)) {
        return jsonResponse({ ok: false, error: "body must be a JSON object with what the step carries" }, 400);
      }
      if (Object.hasOwn(body, "by")) {
        return jsonResponse({ ok: false, error: "the sender comes from sign-in, not from the body" }, 400);
      }
      const event = parseEvent({ ...body, type: endpoint.does });
      if (event === undefined) {
        return jsonResponse({ ok: false, error: `not what ${endpoint.does} carries` }, 400);
      }
      const { snapshot, ...outcome } = await stub.dispatch(id, event, auth.role);
      return jsonResponse({ ...outcome, ...snapshot }, outcome.ok ? 200 : 409);
    } catch (error) {
      if (error instanceof CorruptStateError) {
        return jsonResponse({ ok: false, error: "corrupt persisted state" }, 500);
      }
      return jsonResponse({ ok: false, error: "internal server error" }, 500);
    }
  },
} satisfies ExportedHandler<OrderWorkerEnv>;
