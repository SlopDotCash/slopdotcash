// spec/contributor/publication.md, "Each global skill, its discovery copy, its index entry and llms.txt carry the same digest"
import type { ServerResponse } from "node:http";
import {
  type EmulatorContext,
  type EmulatorOptions,
  type ParsedRequest,
  type RunningEmulator,
  asRecord,
  asString,
  bearerToken,
  createEmulatorServer,
  ownGet,
  sendJson,
} from "vibestack/emulate";

export interface PublishedSkillRecord {
  readonly name: string;
  readonly description: string;
  readonly version: string | null;
  readonly author: string | null;
  readonly repository: string;
  readonly sourcePath: string;
  readonly revision: string;
  readonly revisionStatus: string;
  readonly canonicalUrl: string;
  readonly sha256: string;
  readonly digest: string;
  readonly content: string;
  readonly publishedAt: string;
}

export interface SkillRegistryState {
  readonly skills: Record<string, PublishedSkillRecord>;
  readonly tokens: Record<string, boolean>;
  rejectStatus: number | null;
}

export interface SkillRegistryEmulator extends RunningEmulator<SkillRegistryState> {
  allowToken(token: string, namespace?: string): void;
  setRejectStatus(status: number | null, namespace?: string): void;
}

export const skillRegistryHosts = ["clawhub.ai", "skills.sh", "registry.agentskills.io"] as const;

function createInitialState(): SkillRegistryState {
  return {
    skills: {},
    tokens: {},
    rejectStatus: null,
  };
}

function authorized(state: SkillRegistryState, req: ParsedRequest): boolean {
  const token = bearerToken(req.headers);
  if (token === undefined || token.length === 0) return false;
  const configured = Object.keys(state.tokens);
  if (configured.length === 0) return true;
  return ownGet(state.tokens, token) === true;
}

function handlePublish(state: SkillRegistryState, req: ParsedRequest, res: ServerResponse): void {
  if (!authorized(state, req)) {
    sendJson(res, 401, { error: "unauthorized", message: "Valid bearer token required" });
    return;
  }
  if (state.rejectStatus !== null) {
    sendJson(res, state.rejectStatus, { error: "registry_error", status: state.rejectStatus });
    return;
  }
  const body = asRecord(req.body);
  const name = asString(body?.name);
  const description = asString(body?.description);
  const repository = asString(body?.repository);
  const sourcePath = asString(body?.sourcePath);
  const revision = asString(body?.revision);
  const revisionStatus = asString(body?.revisionStatus);
  const canonicalUrl = asString(body?.canonicalUrl);
  const sha256 = asString(body?.sha256);
  const digest = asString(body?.digest);
  const content = asString(body?.content);
  if (
    !name ||
    !/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/u.test(name) ||
    !description ||
    !repository ||
    !sourcePath ||
    !revision ||
    !revisionStatus ||
    !canonicalUrl ||
    !sha256 ||
    !digest ||
    !content
  ) {
    sendJson(res, 400, { error: "invalid_skill_payload", message: "Missing required skill fields" });
    return;
  }
  const record: PublishedSkillRecord = {
    name,
    description,
    version: asString(body?.version) ?? null,
    author: asString(body?.author) ?? null,
    repository,
    sourcePath,
    revision,
    revisionStatus,
    canonicalUrl,
    sha256,
    digest,
    content,
    publishedAt: "2026-12-05T00:00:00.000Z",
  };
  state.skills[name] = record;
  sendJson(res, 201, {
    ok: true,
    name: record.name,
    digest: record.digest,
    revision: record.revision,
    version: record.version,
  });
}

function handleGet(state: SkillRegistryState, name: string, res: ServerResponse): void {
  const found = ownGet(state.skills, name);
  if (found === undefined) {
    sendJson(res, 404, { error: "not_found", message: `Skill "${name}" not found` });
    return;
  }
  sendJson(res, 200, found);
}

function skillNameFromPath(pathname: string): string | undefined {
  const match = /^\/(?:api\/)?v1\/skills\/([a-z0-9-]+)$/u.exec(pathname);
  return match?.[1];
}

function handleRequest(req: ParsedRequest, res: ServerResponse, ctx: EmulatorContext<SkillRegistryState>): void {
  const state = ctx.getState();
  const isCollection = req.pathname === "/api/v1/skills" || req.pathname === "/v1/skills";
  if (req.method === "POST" && isCollection) {
    handlePublish(state, req, res);
    ctx.save();
    return;
  }
  if (req.method === "GET" && isCollection) {
    sendJson(res, 200, { skills: Object.values(state.skills) });
    return;
  }
  const skillName = req.method === "GET" ? skillNameFromPath(req.pathname) : undefined;
  if (skillName !== undefined) {
    handleGet(state, skillName, res);
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

export async function createSkillRegistryEmulator(options?: EmulatorOptions): Promise<SkillRegistryEmulator> {
  const server = await createEmulatorServer<SkillRegistryState>({
    options,
    createInitial: () => createInitialState(),
    onRequest: handleRequest,
  });

  return {
    ...server,
    allowToken: (token, namespace) => {
      server.getState(namespace).tokens[token] = true;
    },
    setRejectStatus: (status, namespace) => {
      server.getState(namespace).rejectStatus = status;
    },
  };
}
