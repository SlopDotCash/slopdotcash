// spec/points/tangledAwards.md, "Story: Credit a merge on Charter's Tangled copy through a reviewed award"
import type { ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import {
  type EmulatorContext,
  type EmulatorOptions,
  type ParsedRequest,
  type RunningEmulator,
  asNumber,
  asRecord,
  asString,
  createEmulatorServer,
  ownGet,
  sendBytes,
  sendHtml,
  sendJson,
  sendRedirect,
} from "vibestack/emulate";

export interface TangledTicketHead {
  readonly head: string;
  readonly createdAt: string;
}

export interface TangledTicket {
  readonly ticket: number;
  readonly author: string;
  readonly title: string;
  readonly targetBranch: string;
  readonly state: string;
  readonly createdAt: string;
  readonly heads: readonly TangledTicketHead[];
}

export type WaybackReplayMode = "same-capture" | "other-capture" | "other-record";

export interface TangledState {
  repoDid: string;
  ownerDid: string;
  captureStamp: string;
  otherStamp: string;
  readonly tickets: TangledTicket[];
  readonly unsaved: string[];
  readonly replays: Record<string, WaybackReplayMode>;
  readonly saves: string[];
}

export interface TangledEmulator extends RunningEmulator<TangledState> {
  seedTicket(ticket: TangledTicket, namespace?: string): void;
  setUnsaved(url: string, namespace?: string): void;
  setReplayMode(url: string, mode: WaybackReplayMode, namespace?: string): void;
}

export const tangledDefaults = {
  repoDid: "did:plc:g4d6talndgqrt5rwhbehx3cs",
  ownerDid: "did:plc:h5qxrmh3wwje3lcsyqeo5zm6",
  captureStamp: "20261212000000",
  otherStamp: "20261101000000",
} as const;

export const tangledHosts = ["api.tangled.org", "tangled.org", "web.archive.org"] as const;

function createInitialState(): TangledState {
  return {
    repoDid: tangledDefaults.repoDid,
    ownerDid: tangledDefaults.ownerDid,
    captureStamp: tangledDefaults.captureStamp,
    otherStamp: tangledDefaults.otherStamp,
    tickets: [
      {
        ticket: 1,
        author: `did:plc:${"t".repeat(24)}`,
        title: "Emulated Tangled pull request",
        targetBranch: "main",
        state: "completed",
        createdAt: "2026-12-04T00:00:00Z",
        heads: [{ head: "a".repeat(40), createdAt: "2026-12-04T00:05:00Z" }],
      },
    ],
    unsaved: [],
    replays: {},
    saves: [],
  };
}

function escapeHtml(text: string): string {
  return text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;");
}

function ticketRecord(state: TangledState, ticket: TangledTicket) {
  return {
    author: ticket.author,
    uri: `at://${state.repoDid}/org.tangled.track.ticket/${ticket.ticket}`,
    state: ticket.state,
    value: {
      $type: "org.tangled.track.ticket",
      state: ticket.state,
      targetBranch: ticket.targetBranch,
      title: { text: ticket.title },
      createdAt: ticket.createdAt,
    },
  };
}

function handleTangledApi(state: TangledState, req: ParsedRequest, res: ServerResponse): void {
  if (req.pathname === "/xrpc/org.tangled.track.getTicket") {
    const uri = ownGet(req.query, "uri") ?? "";
    const match = state.tickets.find(
      (entry) => `at://${state.repoDid}/org.tangled.track.ticket/${entry.ticket}` === uri,
    );
    if (!match) {
      sendJson(res, 404, { error: "RecordNotFound", message: "Ticket not found" });
      return;
    }
    sendJson(res, 200, ticketRecord(state, match));
    return;
  }
  if (req.pathname === "/xrpc/org.tangled.repo.listPulls") {
    const subject = ownGet(req.query, "subject");
    const status = ownGet(req.query, "status");
    if (subject !== state.repoDid || status !== "completed") {
      sendJson(res, 400, { error: "InvalidRequest" });
      return;
    }
    const listed = state.tickets.filter((entry) => entry.state === status);
    const cursorRaw = ownGet(req.query, "cursor");
    const start = cursorRaw === undefined ? 0 : Number(cursorRaw);
    const items = listed.slice(start, start + 3).map((entry) => ticketRecord(state, entry));
    const next = start + 3 < listed.length ? { cursor: String(start + 3) } : {};
    sendJson(res, 200, { items, total: listed.length, ...next });
    return;
  }
  if (req.pathname === "/xrpc/org.tangled.temp.review.listPatches") {
    const ticketUri = ownGet(req.query, "ticket") ?? "";
    const found = state.tickets.find(
      (entry) => `at://${state.repoDid}/org.tangled.track.ticket/${entry.ticket}` === ticketUri,
    );
    const items = (found?.heads ?? []).map((patch) => ({
      value: {
        base: { oid: "0".repeat(40) },
        head: { oid: patch.head },
        createdAt: patch.createdAt,
        ticket: String(found?.ticket),
      },
    }));
    sendJson(res, 200, { items, total: items.length });
    return;
  }
  sendJson(res, 404, { error: "MethodNotImplemented" });
}

function handleWayback(state: TangledState, req: ParsedRequest, res: ServerResponse): void {
  const saved = /^\/save\/(https:\/\/.+)$/u.exec(req.pathname);
  if (saved !== null) {
    const target = `${saved[1] ?? ""}${req.url.search}`;
    state.saves.push(target);
    if (state.unsaved.includes(target)) {
      sendHtml(res, 520, "<h2>Sorry</h2><p>Job failed</p>");
      return;
    }
    sendRedirect(res, `/web/${state.captureStamp}/${target}`, undefined, 302);
    return;
  }
  if (req.pathname.startsWith(`/web/${state.otherStamp}id_/`)) {
    sendHtml(res, 200, "another capture");
    return;
  }
  const replay = new RegExp(`^/web/${state.captureStamp}(id_)?/(https://.+)$`, "u").exec(req.pathname);
  if (replay !== null) {
    const target = `${replay[2] ?? ""}${req.url.search}`;
    const mode = replay[1] === undefined ? undefined : ownGet(state.replays, target);
    if (mode === "other-capture") {
      sendRedirect(res, `https://web.archive.org/web/${state.otherStamp}id_/${target}`, undefined, 302);
      return;
    }
    if (mode === "same-capture") {
      sendRedirect(res, `/web/${state.captureStamp}/${target}`, undefined, 302);
      return;
    }
    if (mode === "other-record") {
      sendRedirect(res, `/web/${state.captureStamp}id_/${target}0`, undefined, 302);
      return;
    }
    const html = `<html><title>${escapeHtml(target)}</title></html>`;
    sendBytes(res, 200, gzipSync(Buffer.from(html, "utf8")), "text/html; charset=utf-8");
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

function parseHeads(raw: unknown): TangledTicketHead[] {
  if (!Array.isArray(raw)) return [];
  const out: TangledTicketHead[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    const head = asString(rec?.head);
    const createdAt = asString(rec?.createdAt);
    if (head && createdAt) out.push({ head, createdAt });
  }
  return out;
}

function isReplayMode(value: string | undefined): value is WaybackReplayMode {
  return value === "same-capture" || value === "other-capture" || value === "other-record";
}

function applySeed(state: TangledState, raw: Record<string, unknown>): void {
  const ticketRaw = asRecord(raw.ticket);
  if (ticketRaw) {
    const ticket = asNumber(ticketRaw.ticket);
    const author = asString(ticketRaw.author);
    const title = asString(ticketRaw.title);
    if (ticket !== undefined && author && title) {
      const next: TangledTicket = {
        ticket,
        author,
        title,
        targetBranch: asString(ticketRaw.targetBranch) ?? "main",
        state: asString(ticketRaw.state) ?? "completed",
        createdAt: asString(ticketRaw.createdAt) ?? "2026-12-04T00:00:00Z",
        heads: parseHeads(ticketRaw.heads),
      };
      const existingIndex = state.tickets.findIndex((entry) => entry.ticket === ticket);
      if (existingIndex === -1) state.tickets.push(next);
      else state.tickets[existingIndex] = next;
    }
  }
  const unsavedUrl = asString(raw.unsaved);
  if (unsavedUrl && !state.unsaved.includes(unsavedUrl)) state.unsaved.push(unsavedUrl);
  const replayUrl = asString(raw.replayUrl);
  const replayMode = asString(raw.replayMode);
  if (replayUrl && isReplayMode(replayMode)) state.replays[replayUrl] = replayMode;
}

function handleRequest(req: ParsedRequest, res: ServerResponse, ctx: EmulatorContext<TangledState>): void {
  const state = ctx.getState();
  const host = (ownGet(req.headers, "x-emulate-host") ?? "").toLowerCase();

  if (host === "web.archive.org" || req.pathname.startsWith("/save/") || req.pathname.startsWith("/web/")) {
    handleWayback(state, req, res);
    return;
  }
  if (host === "api.tangled.org" || req.pathname.startsWith("/xrpc/")) {
    handleTangledApi(state, req, res);
    return;
  }
  const pullMatch = /^\/[^/]+\/[^/]+\/pulls\/(\d+)$/u.exec(req.pathname);
  if (pullMatch !== null) {
    const ticketNo = Number(pullMatch[1]);
    const found = state.tickets.find((entry) => entry.ticket === ticketNo);
    if (!found) {
      sendHtml(res, 404, "<html><body>Not Found</body></html>");
      return;
    }
    sendHtml(res, 200, `<html><title>PR #${found.ticket}: ${escapeHtml(found.title)}</title><body>${escapeHtml(found.title)}</body></html>`);
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

export async function createTangledEmulator(options?: EmulatorOptions): Promise<TangledEmulator> {
  const server = await createEmulatorServer<TangledState>({
    options,
    createInitial: () => createInitialState(),
    onControl: (req, res, ctx) => {
      if (req.pathname === "/__control/seed" && req.method === "POST") {
        const body = asRecord(req.body);
        if (body) applySeed(ctx.getState(), body);
        ctx.save();
        sendJson(res, 200, { ok: true, namespace: ctx.namespace });
        return true;
      }
      return false;
    },
    onRequest: handleRequest,
  });

  return {
    ...server,
    seedTicket: (ticket, namespace) => {
      const state = server.getState(namespace);
      const index = state.tickets.findIndex((entry) => entry.ticket === ticket.ticket);
      if (index === -1) state.tickets.push(ticket);
      else state.tickets[index] = ticket;
    },
    setUnsaved: (url, namespace) => {
      const state = server.getState(namespace);
      if (!state.unsaved.includes(url)) state.unsaved.push(url);
    },
    setReplayMode: (url, mode, namespace) => {
      server.getState(namespace).replays[url] = mode;
    },
  };
}
