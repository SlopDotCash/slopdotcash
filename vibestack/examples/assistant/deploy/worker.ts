import { DurableObject } from "cloudflare:workers";
import * as Model from "../gen/assistant.ts";
import type { AssistantWorkerEnv } from "../alchemy.run.ts";
import {
  CorruptStateError,
  MAX_BODY_BYTES,
  type PublicAssistantState,
  type RedactedEffect,
  SAFE_SESSION,
  authenticateAssistantSender,
  isJsonContentType,
  loadAssistantColdStateStrict,
  redactEffect,
  toPublicState,
  validateHearPayload,
} from "./lib.ts";

type HearResult =
  | {
      readonly ok: true;
      readonly state: PublicAssistantState;
      readonly refused: readonly string[];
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
    <title>Vibestack Assistant Example</title>
    <style>
      :root { color-scheme: light dark; }
      body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
      code { font-family: ui-monospace, monospace; }
    </style>
  </head>
  <body>
    <h1>Vibestack Assistant Example</h1>
    <p>Verified bounded-budget assistant with atomic delivery queue and secret isolation on Cloudflare Workers + SQLite Durable Objects via Alchemy.</p>
    <ul>
      <li><code>GET /api/health</code></li>
      <li><code>GET /api/state</code> with <code>Authorization: Bearer &lt;token&gt;</code></li>
      <li><code>POST /api/hear</code> with <code>Authorization: Bearer &lt;token&gt;</code> and <code>{"event":{"type":"begin"}}</code> or <code>{"saveCard":"4242-...","said":"begin"}</code>; each actor sends only its own events</li>
    </ul>
  </body>
</html>`;

const refusal = (state: Model.Assistant, type: Model.Event["type"], by: Model.Actor): HearResult => ({
  ok: false,
  status: 409,
  error: `${by} may not ${type} in phase ${state.phase}`,
});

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

export class AssistantDO extends DurableObject {
  private cache?: { state: Model.Assistant; done: RedactedEffect[]; receipts: Set<number> };
  private tablesReady = false;

  private hasTables(): boolean {
    if (this.tablesReady) return true;
    const found = this.ctx.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('assistant_done', 'assistant_receipts')",
      )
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
      "CREATE TABLE IF NOT EXISTS assistant_done (seq INTEGER PRIMARY KEY AUTOINCREMENT, entry TEXT NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS assistant_receipts (delivery INTEGER PRIMARY KEY)",
    );
    this.tablesReady = true;
  }

  private ensureLoaded(createIfMissing: boolean): { state: Model.Assistant; done: RedactedEffect[]; receipts: Set<number> } {
    if (this.cache) return this.cache;
    const tablesExist = this.hasTables();
    const rawState = this.ctx.storage.kv.get<unknown>("state");
    const legacyDone = this.ctx.storage.kv.get<unknown>("done");
    const legacyReceipts = this.ctx.storage.kv.get<unknown>("receipts");
    const hasLegacy = legacyDone !== undefined || legacyReceipts !== undefined;
    if (!tablesExist && rawState === undefined && !hasLegacy) {
      if (!createIfMissing) {
        return { state: Model.initial, done: [], receipts: new Set() };
      }
      this.ensureTables();
      this.cache = { state: Model.initial, done: [], receipts: new Set() };
      return this.cache;
    }
    if (createIfMissing || hasLegacy) {
      this.ensureTables();
    }
    const doneRows = tablesExist
      ? this.ctx.storage.sql.exec<{ entry: string }>("SELECT entry FROM assistant_done ORDER BY seq ASC").toArray()
      : [];
    const receiptRows = tablesExist
      ? this.ctx.storage.sql.exec<{ delivery: number }>("SELECT delivery FROM assistant_receipts").toArray()
      : [];

    const loaded = loadAssistantColdStateStrict(rawState, doneRows, receiptRows, legacyDone, legacyReceipts);

    if (hasLegacy || loaded.restarted) {
      this.ensureTables();
      this.ctx.storage.transactionSync(() => {
        if (loaded.restarted) {
          this.ctx.storage.kv.put("state", loaded.state);
        }
        for (const entry of loaded.migratedDone) {
          this.ctx.storage.sql.exec("INSERT INTO assistant_done (entry) VALUES (?)", JSON.stringify(entry));
        }
        for (const delivery of loaded.migratedReceipts) {
          this.ctx.storage.sql.exec("INSERT OR IGNORE INTO assistant_receipts (delivery) VALUES (?)", delivery);
        }
        if (legacyDone !== undefined) this.ctx.storage.kv.delete("done");
        if (legacyReceipts !== undefined) this.ctx.storage.kv.delete("receipts");
      });
      loaded.done.push(...loaded.migratedDone);
      for (const delivery of loaded.migratedReceipts) loaded.receipts.add(delivery);
    }

    this.cache = { state: loaded.state, done: loaded.done, receipts: loaded.receipts };
    return this.cache;
  }

  private commit(
    nextState: Model.Assistant,
    addedDone: readonly RedactedEffect[],
    addedReceipts: readonly number[],
  ): void {
    const current = this.ensureLoaded(true);
    try {
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.kv.put("state", nextState);
        for (const entry of addedDone) {
          this.ctx.storage.sql.exec("INSERT INTO assistant_done (entry) VALUES (?)", JSON.stringify(entry));
        }
        for (const delivery of addedReceipts) {
          this.ctx.storage.sql.exec("INSERT OR IGNORE INTO assistant_receipts (delivery) VALUES (?)", delivery);
        }
      });
    } catch (error) {
      this.cache = undefined;
      throw error;
    }
    const nextDone = addedDone.length > 0 ? [...current.done, ...addedDone] : current.done;
    const nextReceipts = new Set(current.receipts);
    for (const delivery of addedReceipts) nextReceipts.add(delivery);
    this.cache = { state: nextState, done: nextDone, receipts: nextReceipts };
  }

  async getState(): Promise<PublicAssistantState> {
    const current = this.ensureLoaded(false);
    return toPublicState(current.state, current.done);
  }

  async purgeSmoke(): Promise<void> {
    this.cache = undefined;
    this.tablesReady = false;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    this.cache = undefined;
    this.tablesReady = false;
    await this.ctx.storage.deleteAll();
  }

  async hear(session: string, payload: unknown, by: Model.Actor): Promise<HearResult> {
    const validated = validateHearPayload(payload);
    if (!validated.ok) {
      return { ok: false, status: validated.status, error: validated.error };
    }
    const { event, saveCard, said } = validated.input;
    const loaded = this.ensureLoaded(true);
    let state = loaded.state;
    const seenReceipts = new Set(loaded.receipts);
    const addedDone: RedactedEffect[] = [];
    const addedReceipts: number[] = [];

    if (event !== undefined) {
      if (!Model.enabled(state, event, by)) {
        return refusal(state, event.type, by);
      }
      if (event.type === "acknowledge") {
        const carried = state.pending[0];
        if (carried && !seenReceipts.has(event.delivery)) {
          addedDone.push(redactEffect(carried));
          seenReceipts.add(event.delivery);
          addedReceipts.push(event.delivery);
        }
      }
      state = Model.step(state, event, by).state;
      this.commit(state, addedDone, addedReceipts);
      if (session.startsWith("smoke-")) {
        await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS);
      }
      const committed = this.ensureLoaded(true);
      return { ok: true, state: toPublicState(committed.state, committed.done), refused: [] };
    }

    if (saveCard !== undefined) {
      const saveEvent = Model.parseEvent({ type: "saveCard", card: saveCard });
      if (saveEvent === undefined) {
        return { ok: false, status: 400, error: "saveCard must be a non-empty string" };
      }
      if (!Model.enabled(state, saveEvent, by)) {
        return refusal(state, saveEvent.type, by);
      }
      state = Model.step(state, saveEvent, by).state;
    }

    if (said !== undefined) {
      const saidEvent: Model.Event = { type: said };
      if (!Model.enabled(state, saidEvent, by)) {
        return refusal(state, saidEvent.type, by);
      }
      state = Model.step(state, saidEvent, by).state;
    }

    this.commit(state, addedDone, addedReceipts);
    if (session.startsWith("smoke-")) {
      await this.ctx.storage.setAlarm(Date.now() + SMOKE_TTL_MS);
    }
    const committed = this.ensureLoaded(true);
    return { ok: true, state: toPublicState(committed.state, committed.done), refused: [] };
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
        return jsonResponse({ ok: true, example: "assistant" });
      }
      const session = url.searchParams.get("session") ?? "default";
      if (!SAFE_SESSION.test(session)) {
        return jsonResponse({ ok: false, error: "invalid session" }, 400);
      }
      if (request.method === "GET" && url.pathname === "/api/state") {
        const auth = await authenticateAssistantSender(env.SENDER_TOKENS, request.headers.get("authorization"));
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }
        return jsonResponse(await env.ASSISTANT.getByName(session).getState());
      }
      if (request.method === "DELETE" && url.pathname === "/api/state") {
        const auth = await authenticateAssistantSender(env.SENDER_TOKENS, request.headers.get("authorization"));
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status);
        }
        if (!session.startsWith("smoke-")) {
          return jsonResponse({ ok: false, error: "only smoke sessions may be deleted" }, 403);
        }
        await env.ASSISTANT.getByName(session).purgeSmoke();
        return jsonResponse({ ok: true, purged: session });
      }
      if (request.method === "POST" && url.pathname === "/api/hear") {
        const auth = await authenticateAssistantSender(env.SENDER_TOKENS, request.headers.get("authorization"));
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
        const result = await env.ASSISTANT.getByName(session).hear(session, parsed.data, auth.by);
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
} satisfies ExportedHandler<AssistantWorkerEnv>;
