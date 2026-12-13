// spec/backend/xConnection.md, "The verified X ID is reserved forever to the first GitHub identity that links it"; spec/backend/accounts.md, "The X flow is started by a live session and committed only while that session lives"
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
  randomToken,
  sendJson,
  sendRedirect,
  verifyPkceS256,
} from "vibestack/emulate";

export interface XOAuthUser {
  readonly id: string;
  readonly username: string;
  readonly name: string;
}

export interface XOAuthCodeRecord {
  readonly code: string;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly userId: string;
  used: boolean;
}

export interface XOAuthTokenRecord {
  readonly token: string;
  readonly clientId: string;
  readonly userId: string;
  revoked: boolean;
}

export interface XOAuthState {
  readonly users: Record<string, XOAuthUser>;
  readonly codes: Record<string, XOAuthCodeRecord>;
  readonly tokens: Record<string, XOAuthTokenRecord>;
  readonly clients: Record<string, string>;
  defaultUserId: string;
}

export interface XOAuthEmulator extends RunningEmulator<XOAuthState> {
  seedUser(user: XOAuthUser, namespace?: string): void;
  setDefaultUser(userId: string, namespace?: string): void;
  registerClient(clientId: string, clientSecret: string, namespace?: string): void;
}

export const xOAuthHosts = ["api.x.com", "x.com"] as const;

function createInitialState(): XOAuthState {
  const defaultUser: XOAuthUser = {
    id: "4200001",
    username: "slop_builder",
    name: "Slop Builder",
  };
  return {
    users: { [defaultUser.id]: defaultUser },
    codes: {},
    tokens: {},
    clients: {},
    defaultUserId: defaultUser.id,
  };
}

function parseBasicCredentials(authorization: string | undefined): { readonly clientId: string; readonly clientSecret: string } | undefined {
  if (!authorization) return undefined;
  const match = /^Basic\s+(\S+)$/iu.exec(authorization.trim());
  if (!match?.[1]) return undefined;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator <= 0) return undefined;
  try {
    return {
      clientId: decodeURIComponent(decoded.slice(0, separator)),
      clientSecret: decodeURIComponent(decoded.slice(separator + 1)),
    };
  } catch {
    return undefined;
  }
}

function clientAuthorized(state: XOAuthState, authorization: string | undefined): { readonly clientId: string } | undefined {
  const creds = parseBasicCredentials(authorization);
  if (!creds || creds.clientId === "" || creds.clientSecret === "") return undefined;
  const registered = Object.keys(state.clients);
  if (registered.length === 0) return { clientId: creds.clientId };
  const expected = ownGet(state.clients, creds.clientId);
  return expected !== undefined && expected === creds.clientSecret ? { clientId: creds.clientId } : undefined;
}

function handleAuthorize(state: XOAuthState, req: ParsedRequest, res: ServerResponse): void {
  const responseType = ownGet(req.query, "response_type");
  const clientId = ownGet(req.query, "client_id") ?? "";
  const redirectUri = ownGet(req.query, "redirect_uri") ?? "";
  const stateParam = ownGet(req.query, "state") ?? "";
  const challenge = ownGet(req.query, "code_challenge") ?? "";
  const method = ownGet(req.query, "code_challenge_method") ?? "";
  if (responseType !== "code" || !clientId || !redirectUri || !challenge || method !== "S256") {
    sendJson(res, 400, { error: "invalid_request", error_description: "Missing required OAuth2 PKCE parameters" });
    return;
  }
  const requestedUser = ownGet(req.query, "user_id");
  const userId = requestedUser && ownGet(state.users, requestedUser) ? requestedUser : state.defaultUserId;
  const code = randomToken("xcode_");
  state.codes[code] = {
    code,
    clientId,
    redirectUri,
    codeChallenge: challenge,
    userId,
    used: false,
  };
  let location: URL;
  try {
    location = new URL(redirectUri);
  } catch {
    sendJson(res, 400, { error: "invalid_request", error_description: "redirect_uri is not a URL" });
    return;
  }
  if (location.protocol !== "http:" && location.protocol !== "https:") {
    sendJson(res, 400, { error: "invalid_request", error_description: "redirect_uri is not a URL" });
    return;
  }
  location.searchParams.set("code", code);
  if (stateParam) location.searchParams.set("state", stateParam);
  sendRedirect(res, location.toString(), undefined, 302);
}

function handleToken(state: XOAuthState, req: ParsedRequest, res: ServerResponse): void {
  const client = clientAuthorized(state, ownGet(req.headers, "authorization"));
  if (!client) {
    sendJson(res, 401, { error: "invalid_client" });
    return;
  }
  const grantType = asString(ownGet(req.params, "grant_type"));
  const code = asString(ownGet(req.params, "code"));
  const redirectUri = asString(ownGet(req.params, "redirect_uri"));
  const verifier = asString(ownGet(req.params, "code_verifier"));
  if (grantType !== "authorization_code" || !code || !redirectUri || !verifier) {
    sendJson(res, 400, { error: "invalid_request" });
    return;
  }
  const record = ownGet(state.codes, code);
  if (
    !record ||
    record.used ||
    record.clientId !== client.clientId ||
    record.redirectUri !== redirectUri ||
    !verifyPkceS256(verifier, record.codeChallenge)
  ) {
    sendJson(res, 400, { error: "invalid_grant" });
    return;
  }
  record.used = true;
  const token = randomToken("xat_");
  state.tokens[token] = { token, clientId: client.clientId, userId: record.userId, revoked: false };
  sendJson(res, 200, {
    token_type: "bearer",
    expires_in: 7200,
    access_token: token,
    scope: "tweet.read users.read",
  });
}

function handleUsersMe(state: XOAuthState, req: ParsedRequest, res: ServerResponse): void {
  const token = bearerToken(req.headers);
  const record = ownGet(state.tokens, token);
  if (!record || record.revoked) {
    sendJson(res, 401, { title: "Unauthorized", detail: "Unauthorized", type: "about:blank", status: 401 });
    return;
  }
  const user = ownGet(state.users, record.userId);
  if (!user) {
    sendJson(res, 404, { title: "Not Found", detail: "User not found", type: "about:blank", status: 404 });
    return;
  }
  sendJson(res, 200, { data: { id: user.id, username: user.username, name: user.name } });
}

function handleRevoke(state: XOAuthState, req: ParsedRequest, res: ServerResponse): void {
  const client = clientAuthorized(state, ownGet(req.headers, "authorization"));
  if (!client) {
    sendJson(res, 401, { error: "invalid_client" });
    return;
  }
  const token = asString(ownGet(req.params, "token"));
  const record = ownGet(state.tokens, token);
  if (record && record.clientId === client.clientId) {
    record.revoked = true;
  }
  sendJson(res, 200, { revoked: true });
}

function applySeed(state: XOAuthState, raw: Record<string, unknown>): void {
  const userRaw = asRecord(raw.user);
  if (userRaw) {
    const id = asString(userRaw.id);
    const username = asString(userRaw.username);
    if (id && username) {
      state.users[id] = { id, username, name: asString(userRaw.name) ?? username };
    }
  }
  const defaultUserId = asString(raw.defaultUserId);
  if (defaultUserId && ownGet(state.users, defaultUserId)) state.defaultUserId = defaultUserId;
  const clientRaw = asRecord(raw.client);
  if (clientRaw) {
    const clientId = asString(clientRaw.clientId);
    const clientSecret = asString(clientRaw.clientSecret);
    if (clientId && clientSecret) state.clients[clientId] = clientSecret;
  }
}

function handleRequest(req: ParsedRequest, res: ServerResponse, ctx: EmulatorContext<XOAuthState>): void {
  const state = ctx.getState();
  if (req.method === "GET" && req.pathname === "/i/oauth2/authorize") {
    handleAuthorize(state, req, res);
    return;
  }
  if (req.method === "POST" && req.pathname === "/2/oauth2/token") {
    handleToken(state, req, res);
    return;
  }
  if (req.method === "GET" && req.pathname === "/2/users/me") {
    handleUsersMe(state, req, res);
    return;
  }
  if (req.method === "POST" && req.pathname === "/2/oauth2/revoke") {
    handleRevoke(state, req, res);
    return;
  }
  sendJson(res, 404, { title: "Not Found", status: 404 });
}

export async function createXOAuthEmulator(options?: EmulatorOptions): Promise<XOAuthEmulator> {
  const server = await createEmulatorServer<XOAuthState>({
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
    seedUser: (user, namespace) => {
      server.getState(namespace).users[user.id] = user;
    },
    setDefaultUser: (userId, namespace) => {
      server.getState(namespace).defaultUserId = userId;
    },
    registerClient: (clientId, clientSecret, namespace) => {
      server.getState(namespace).clients[clientId] = clientSecret;
    },
  };
}
