// spec/points/tangledAwards.md, "Story: Credit a merge on Charter's Tangled copy through a reviewed award"
import { gzipSync } from "node:zlib";
import type { Fetcher } from "@repo/platform/bindings";
import { userNodeId } from "./u10/actors.ts";

export const repoDid = "did:plc:g4d6talndgqrt5rwhbehx3cs";
export const slopRepoDid = "did:plc:zanpqzmsxihrkt4m5cjocoxy";
export const ownerDid = "did:plc:h5qxrmh3wwje3lcsyqeo5zm6";
export type CopyId = "charter" | "slopdotcash";
const copyDids: Readonly<Record<CopyId, string>> = { charter: repoDid, slopdotcash: slopRepoDid };
const copyPaths: Readonly<Record<CopyId, string>> = { charter: "dpiers1.tngl.sh/charter", slopdotcash: "slop.cash/slopdotcash" };
/** @throws {never} */
export function pullPage(ticket: number, copy: CopyId = "charter"): string {
  return `https://tangled.org/${copyPaths[copy]}/pulls/${ticket}`;
}
/** @throws {never} */
export function recordUrl(ticket: number, copy: CopyId = "charter"): string {
  return `https://api.tangled.org/xrpc/org.tangled.track.getTicket?uri=at:%2F%2F${copyDids[copy]}%2Forg.tangled.track.ticket%2F${ticket}`;
}
export const otherStamp = "20261101000000";
export const captureStamp = "20261212000000";
/** @throws {never} */
export function capturedHtml(url: string): string {
  return `<html><title>${url}</title></html>`;
}

export interface FakeTicket {
  readonly ticket: number;
  readonly author: string;
  readonly heads: readonly { readonly head: string; readonly createdAt: string }[];
  readonly title: string;
  readonly targetBranch?: string | null;
}

export interface TangledWorld {
  copy?: CopyId;
  readonly tickets: FakeTicket[];
  readonly links: { did: string; githubId: string; githubNodeId: string; githubLogin: string; linkedAt: string }[];
  readonly unsaved: Set<string>;
  readonly replays: Map<string, "same-capture" | "other-capture" | "other-record">;
  readonly handles: Map<string, string>;
  readonly saves: string[];
  optedIn: boolean;
  projectOutages: number;
  projectReads: number;
}

/** @throws {never} */
export function linkOf(did: string, githubId: number, login: string) {
  return { did, githubId: String(githubId), githubNodeId: userNodeId(githubId), githubLogin: login, linkedAt: "2026-12-02T00:00:00.000Z" };
}

/** @throws {never} */
export function slopProject(optedIn: boolean) {
  return {
    schemaVersion: "1",
    id: "slopdotcash",
    status: "active",
    listingTier: "community",
    authority: { repositoryNodeId: "R_kgDOPslop0" },
    reward: { kind: "monthly-pool", committedMinor: "0", monthlyCapMinor: "1000000000", ...(optedIn ? { externalEvaluations: { enabled: true } } : {}) },
    skill: { sourcePath: "skills/project-contributor-template" },
    repositories: [{ id: "SlopDotCash/slopdotcash", displayName: "SlopDotCash/slopdotcash", githubUrl: "https://github.com/SlopDotCash/slopdotcash", description: "Slop", integrationBranch: "develop" }],
  };
}

/** @throws {never} */
export function charterProject(optedIn: boolean) {
  return {
    schemaVersion: "1",
    id: "charter",
    status: "active",
    listingTier: "community",
    authority: { repositoryNodeId: "R_kgDOVNtFcA" },
    reward: { kind: "monthly-pool", committedMinor: "0", monthlyCapMinor: "200000000", ...(optedIn ? { externalEvaluations: { enabled: true } } : {}) },
    skill: { sourcePath: "skills/project-contributor-template" },
    repositories: [{ id: "drew-dot-com/charter", displayName: "drew-dot-com/charter", githubUrl: "https://github.com/drew-dot-com/charter", description: "Charter", integrationBranch: "main" }],
  };
}

function worldDid(world: TangledWorld): string {
  return copyDids[world.copy ?? "charter"];
}

function page(world: TangledWorld, cursor: string | null) {
  const start = cursor === null ? 0 : Number(cursor);
  const items = world.tickets.slice(start, start + 3).map((ticket) => ({
    author: ticket.author,
    uri: `at://${worldDid(world)}/org.tangled.track.ticket/${ticket.ticket}`,
    state: "completed",
    value: { $type: "org.tangled.track.ticket", state: "completed", ...(ticket.targetBranch === null ? {} : { targetBranch: ticket.targetBranch ?? "main" }), title: { text: ticket.title }, createdAt: "2026-12-04T00:00:00Z" },
  }));
  const next = start + 3 < world.tickets.length ? { cursor: String(start + 3) } : {};
  return { items, total: world.tickets.length, ...next };
}

function patches(world: TangledWorld, uri: string) {
  const found = world.tickets.find((ticket) => `at://${worldDid(world)}/org.tangled.track.ticket/${ticket.ticket}` === uri);
  const items = (found?.heads ?? []).map((patch) => ({ value: { base: { oid: "0".repeat(40) }, head: { oid: patch.head }, createdAt: patch.createdAt, ticket: String(found?.ticket) } }));
  return { items, total: items.length };
}

function answer(world: TangledWorld, request: Request): Response {
  const url = new URL(request.url);
  if (url.origin === "https://api.tangled.org" && url.pathname === "/xrpc/org.tangled.repo.listPulls") {
    if (url.searchParams.get("subject") !== worldDid(world) || url.searchParams.get("status") !== "completed") return new Response("bad", { status: 400 });
    return Response.json(page(world, url.searchParams.get("cursor")));
  }
  if (url.origin === "https://api.tangled.org" && url.pathname === "/xrpc/org.tangled.temp.review.listPatches") return Response.json(patches(world, url.searchParams.get("ticket") ?? ""));
  if (url.href === "https://slop.cash/api/v1/tangled-links") return Response.json({ links: world.links });
  if (url.href === "https://slop.cash/api/v1/projects/charter" || url.href === "https://slop.cash/api/v1/projects/slopdotcash") {
    world.projectReads += 1;
    if (world.projectOutages > 0) {
      world.projectOutages -= 1;
      return new Response("unavailable", { status: 503 });
    }
    const project = url.pathname.endsWith("/slopdotcash") ? slopProject(world.optedIn) : charterProject(world.optedIn);
    return Response.json({ schemaVersion: "1", project, revision: 3, manifestSha256: "a".repeat(64), updatedAt: "2026-12-02T00:00:00.000Z", skillsPublished: true, vetting: {} });
  }
  if (url.origin === "https://plc.directory") {
    const handle = world.handles.get(url.pathname.slice(1));
    return Response.json({ alsoKnownAs: handle === undefined ? [] : [`at://${handle}`] });
  }
  const saved = /^\/save\/(https:\/\/.+)$/u.exec(url.pathname);
  if (url.origin === "https://web.archive.org" && saved !== null) {
    const target = `${saved[1] ?? ""}${url.search}`;
    world.saves.push(target);
    if (world.unsaved.has(target)) return new Response("<h2>Sorry</h2><p>Job failed</p>", { status: 520 });
    return new Response(null, { status: 302, headers: { location: `/web/${captureStamp}/${target}` } });
  }
  if (url.origin === "https://web.archive.org" && url.pathname.startsWith(`/web/${otherStamp}id_/`)) return new Response("another capture", { status: 200 });
  const replay = new RegExp(`^/web/${captureStamp}(id_)?/(https://.+)$`, "u").exec(url.pathname);
  if (url.origin === "https://web.archive.org" && replay !== null) {
    const target = `${replay[2] ?? ""}${url.search}`;
    const redirect = replay[1] === undefined ? undefined : world.replays.get(target);
    if (redirect === "other-capture") return new Response(null, { status: 302, headers: { location: `https://web.archive.org/web/${otherStamp}id_/${target}` } });
    if (redirect === "same-capture") return new Response(null, { status: 302, headers: { location: `/web/${captureStamp}/${target}` } });
    if (redirect === "other-record") return new Response(null, { status: 302, headers: { location: `/web/${captureStamp}id_/${target}0` } });
    return new Response(gzipSync(Buffer.from(capturedHtml(target))), { status: 200 });
  }
  return new Response("not found", { status: 404 });
}

/** @throws {never} */
export function fetcherOf(world: TangledWorld): Fetcher {
  return { fetch: (request) => Promise.resolve(answer(world, request)) };
}
