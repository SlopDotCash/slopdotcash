// spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"
import type { ServerResponse } from "node:http";
import {
  type EmulatorContext,
  type EmulatorOptions,
  type ParsedRequest,
  type RunningEmulator,
  asBoolean,
  asRecord,
  asString,
  asStringArray,
  createEmulatorServer,
  ownGet,
  sendBytes,
  sendJson,
} from "vibestack/emulate";

export interface AtprotoIdentity {
  readonly did: string;
  readonly handle: string;
  readonly pdsHost: string;
  readonly authServers?: readonly string[];
  readonly dnsTxt?: boolean;
  readonly wellKnownDid?: boolean;
  readonly didWeb?: boolean;
}

export interface AtprotoPost {
  readonly uri: string;
  readonly cid: string;
  readonly authorDid: string;
  readonly authorHandle: string;
  readonly text: string;
  readonly indexedAt: string;
  readonly reply?: {
    readonly root: { readonly uri: string; readonly cid: string };
    readonly parent: { readonly uri: string; readonly cid: string };
  };
  readonly repost?: boolean;
}

export interface AtprotoProfile {
  readonly did: string;
  readonly handle: string;
  readonly displayName: string;
  readonly description: string;
}

export interface AtprotoCreatedRecord {
  readonly repo: string;
  readonly collection: string;
  readonly record: unknown;
  readonly uri: string;
  readonly cid: string;
}

export interface AtprotoState {
  readonly dids: Record<string, AtprotoIdentity>;
  readonly posts: AtprotoPost[];
  readonly profiles: Record<string, AtprotoProfile>;
  readonly codes: Record<string, string>;
  readonly usedCodes: string[];
  readonly refreshTokens: Record<string, string>;
  readonly accessTokens: Record<string, string>;
  readonly refusedTokens: string[];
  readonly createdRecords: AtprotoCreatedRecord[];
  issued: number;
  lifetime: number;
  scope: string;
  authNonce: string;
  dataNonce: string;
  tangledIssuer: string;
}

export interface AtprotoEmulator extends RunningEmulator<AtprotoState> {
  seedIdentity(identity: AtprotoIdentity, namespace?: string): void;
  seedPost(post: AtprotoPost, namespace?: string): void;
  seedProfile(profile: AtprotoProfile, namespace?: string): void;
  seedCode(code: string, did: string, namespace?: string): void;
}

export const atprotoDefaults = {
  issuer: "https://bsky.social",
  charterDid: "did:plc:ebk3b5xh4mm67i7uyrrzg27t",
  aliceDid: `did:plc:${"a".repeat(24)}`,
  bobDid: `did:plc:${"b".repeat(24)}`,
  carolDid: `did:plc:${"c".repeat(24)}`,
  daveDid: `did:plc:${"d".repeat(24)}`,
  erinDid: "did:web:erin.example.com",
  tangledAliceDid: `did:plc:${"t".repeat(24)}`,
  tangledOrigin: "https://tngl.sh",
  alicePdsHost: "shiitake.us-east.host.bsky.network",
  bobPdsHost: "oyster.us-west.host.bsky.network",
  authNonce: "auth-nonce-1",
  dataNonce: "data-nonce-1",
} as const;

export const atprotoHosts = [
  "plc.directory",
  "cloudflare-dns.com",
  "public.api.bsky.app",
  "bsky.app",
  "bsky.social",
  "tngl.sh",
  "alice.tngl.sh",
  "carol.tngl.sh",
  "nobody.tngl.sh",
  "erin.example.com",
  atprotoDefaults.alicePdsHost,
  atprotoDefaults.bobPdsHost,
] as const;

function createInitialState(): AtprotoState {
  const {
    issuer,
    charterDid,
    aliceDid,
    bobDid,
    carolDid,
    daveDid,
    erinDid,
    tangledAliceDid,
    tangledOrigin,
    alicePdsHost,
    bobPdsHost,
    authNonce,
    dataNonce,
  } = atprotoDefaults;

  const dids: Record<string, AtprotoIdentity> = {
    [aliceDid]: {
      did: aliceDid,
      handle: "alice.bsky.social",
      pdsHost: alicePdsHost,
      authServers: [issuer],
      dnsTxt: true,
    },
    [bobDid]: {
      did: bobDid,
      handle: "bob.example.com",
      pdsHost: bobPdsHost,
      authServers: ["https://elsewhere.example", issuer],
      dnsTxt: true,
    },
    [carolDid]: {
      did: carolDid,
      handle: "carol.tngl.sh",
      pdsHost: "tngl.sh",
      authServers: [tangledOrigin],
      wellKnownDid: true,
    },
    [tangledAliceDid]: {
      did: tangledAliceDid,
      handle: "alice.tngl.sh",
      pdsHost: "tngl.sh",
      authServers: [tangledOrigin],
      wellKnownDid: true,
    },
    [daveDid]: {
      did: daveDid,
      handle: "dave.example.com",
      pdsHost: "10.0.0.5",
      dnsTxt: true,
    },
    [erinDid]: {
      did: erinDid,
      handle: "erin.example.com",
      pdsHost: "tngl.sh",
      authServers: [tangledOrigin],
      wellKnownDid: true,
      didWeb: true,
    },
  };

  const parent = { uri: `at://${aliceDid}/app.bsky.feed.post/3kalicepost`, cid: "bafyrealicepost" };
  const posts: AtprotoPost[] = [
    {
      uri: `at://${charterDid}/app.bsky.feed.post/3kpost1`,
      cid: "bafyreicharterpost",
      authorDid: charterDid,
      authorHandle: "charter.slop.cash",
      text: "Charter shipped a release.",
      indexedAt: "2026-12-01T10:00:00.000Z",
    },
    {
      uri: `at://${bobDid}/app.bsky.feed.post/3kbobreply`,
      cid: "bafyreibobreply",
      authorDid: bobDid,
      authorHandle: "bob.example.com",
      text: "Bob answered Alice.",
      indexedAt: "2026-12-01T09:00:00.000Z",
      reply: { root: parent, parent },
      repost: true,
    },
  ];

  const profiles: Record<string, AtprotoProfile> = {
    [charterDid]: {
      did: charterDid,
      handle: "charter.slop.cash",
      displayName: "Charter",
      description: "Charter project updates.",
    },
    [aliceDid]: {
      did: aliceDid,
      handle: "alice.bsky.social",
      displayName: "Alice",
      description: "Contributor on Bluesky.",
    },
  };

  return {
    dids,
    posts,
    profiles,
    codes: {
      "code-alice": aliceDid,
      "code-bob": bobDid,
      "code-carol": carolDid,
      "code-tangled-alice": tangledAliceDid,
    },
    usedCodes: [],
    refreshTokens: {},
    accessTokens: {},
    refusedTokens: [],
    createdRecords: [],
    issued: 0,
    lifetime: 3600,
    scope: "atproto transition:generic",
    authNonce,
    dataNonce,
    tangledIssuer: tangledOrigin,
  };
}

function didDocument(identity: AtprotoIdentity) {
  return {
    id: identity.did,
    alsoKnownAs: [`at://${identity.handle}`],
    service: [
      {
        id: "#atproto_pds",
        type: "AtprotoPersonalDataServer",
        serviceEndpoint: `https://${identity.pdsHost}`,
      },
    ],
  };
}

function dpopNonceFromHeader(dpop: string | undefined): string | undefined {
  if (!dpop) return undefined;
  const payload = dpop.split(".")[1];
  if (!payload) return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return asString(asRecord(parsed)?.nonce);
  } catch {
    return undefined;
  }
}

function findByHandle(state: AtprotoState, handle: string): AtprotoIdentity | undefined {
  const lower = handle.toLowerCase();
  return Object.values(state.dids).find((entry) => entry.handle.toLowerCase() === lower);
}

function handleDnsQuery(state: AtprotoState, req: ParsedRequest, res: ServerResponse): void {
  const name = (ownGet(req.query, "name") ?? "").replace(/\.$/u, "").toLowerCase();
  const handle = name.startsWith("_atproto.") ? name.slice("_atproto.".length) : "";
  const identity = handle ? findByHandle(state, handle) : undefined;
  if (!identity || identity.dnsTxt !== true) {
    sendJson(res, 200, { Status: 0 });
    return;
  }
  sendJson(res, 200, {
    Status: 0,
    Answer: [{ name: ownGet(req.query, "name") ?? name, type: 16, data: `"did=${identity.did}"` }],
  });
}

function handlePublicApi(state: AtprotoState, req: ParsedRequest, res: ServerResponse): void {
  if (req.pathname === "/xrpc/app.bsky.feed.getAuthorFeed") {
    const actor = ownGet(req.query, "actor");
    const matching = actor
      ? state.posts.filter((post) => post.authorDid === actor || post.authorHandle === actor || post.repost === true)
      : state.posts;
    const feed = (matching.length > 0 ? matching : state.posts).map((item) => ({
      post: {
        uri: item.uri,
        cid: item.cid,
        author: { did: item.authorDid, handle: item.authorHandle },
        record: {
          text: item.text,
          ...(item.reply ? { reply: item.reply } : {}),
        },
        indexedAt: item.indexedAt,
      },
      ...(item.reply ? { reply: item.reply } : {}),
      ...(item.repost ? { reason: { $type: "app.bsky.feed.defs#reasonRepost" } } : {}),
    }));
    sendJson(res, 200, { feed });
    return;
  }
  if (req.pathname === "/xrpc/app.bsky.actor.getProfile") {
    const actor = ownGet(req.query, "actor") ?? "";
    const profile =
      ownGet(state.profiles, actor) ??
      Object.values(state.profiles).find((entry) => entry.handle === actor);
    if (!profile) {
      sendJson(res, 400, { error: "InvalidRequest", message: "Profile not found" });
      return;
    }
    sendJson(res, 200, profile);
    return;
  }
  if (req.pathname === "/xrpc/app.bsky.feed.getPostThread") {
    sendJson(res, 200, { thread: { replies: [] } });
    return;
  }
  if (req.pathname === "/xrpc/com.atproto.identity.resolveHandle") {
    const handle = ownGet(req.query, "handle") ?? "";
    const identity = findByHandle(state, handle);
    if (!identity) {
      sendJson(res, 400, { error: "InvalidRequest", message: "Unable to resolve handle" });
      return;
    }
    sendJson(res, 200, { did: identity.did });
    return;
  }
  sendJson(res, 404, { error: "MethodNotImplemented" });
}

function issueToken(state: AtprotoState, sub: string, res: ServerResponse): void {
  state.issued += 1;
  const accessToken = `access-${state.issued}`;
  const refreshToken = `refresh-${state.issued}`;
  state.accessTokens[accessToken] = sub;
  state.refreshTokens[refreshToken] = sub;
  sendJson(
    res,
    200,
    {
      access_token: accessToken,
      token_type: "DPoP",
      refresh_token: refreshToken,
      expires_in: state.lifetime,
      sub,
      scope: state.scope,
    },
    { "dpop-nonce": state.authNonce },
  );
}

function handleAuthServer(state: AtprotoState, req: ParsedRequest, res: ServerResponse, host: string): void {
  const origin = `https://${host}`;
  if (req.pathname === "/.well-known/oauth-authorization-server") {
    sendJson(res, 200, {
      issuer: origin,
      pushed_authorization_request_endpoint: `${origin}/oauth/par`,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
    });
    return;
  }
  const nonce = dpopNonceFromHeader(ownGet(req.headers, "dpop"));
  if (nonce !== state.authNonce) {
    sendJson(res, 400, { error: "use_dpop_nonce" }, { "dpop-nonce": state.authNonce });
    return;
  }
  if (req.pathname === "/oauth/par" && req.method === "POST") {
    const seq = state.issued + 1;
    sendJson(
      res,
      201,
      { request_uri: `urn:ietf:params:oauth:request_uri:req-${seq}`, expires_in: 299 },
      { "dpop-nonce": state.authNonce },
    );
    return;
  }
  if (req.pathname === "/oauth/token" && req.method === "POST") {
    const grantType = asString(ownGet(req.params, "grant_type"));
    if (grantType !== "refresh_token" && grantType !== "authorization_code") {
      sendJson(res, 400, { error: "unsupported_grant_type" });
      return;
    }
    if (grantType === "refresh_token") {
      const refresh = asString(ownGet(req.params, "refresh_token"));
      const sub = ownGet(state.refreshTokens, refresh);
      if (refresh && sub) {
        delete state.refreshTokens[refresh];
        issueToken(state, sub, res);
        return;
      }
      sendJson(res, 400, { error: "invalid_grant" });
      return;
    }
    const code = asString(ownGet(req.params, "code"));
    const sub = ownGet(state.codes, code);
    if (!code || !sub || state.usedCodes.includes(code)) {
      sendJson(res, 400, { error: "invalid_grant" });
      return;
    }
    state.usedCodes.push(code);
    issueToken(state, sub, res);
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

function handleDataServer(state: AtprotoState, req: ParsedRequest, res: ServerResponse, host: string): void {
  const origin = `https://${host}`;
  if (req.pathname === "/.well-known/oauth-protected-resource") {
    const match = Object.values(state.dids).find((entry) => entry.pdsHost === host);
    const authServers =
      host === "tngl.sh"
        ? [state.tangledIssuer]
        : (match?.authServers ?? [atprotoDefaults.issuer]);
    sendJson(res, 200, { resource: origin, authorization_servers: authServers });
    return;
  }
  if (req.pathname === "/xrpc/com.atproto.repo.createRecord" && req.method === "POST") {
    const nonce = dpopNonceFromHeader(ownGet(req.headers, "dpop"));
    if (nonce !== state.dataNonce) {
      sendJson(
        res,
        401,
        { error: "use_dpop_nonce" },
        { "dpop-nonce": state.dataNonce, "www-authenticate": 'DPoP error="use_dpop_nonce"' },
      );
      return;
    }
    const authorization = ownGet(req.headers, "authorization") ?? "";
    const token = authorization.startsWith("DPoP ") ? authorization.slice("DPoP ".length) : "";
    const account = ownGet(state.accessTokens, token);
    if (!account || state.refusedTokens.includes(token)) {
      sendJson(res, 401, { error: "InvalidToken" });
      return;
    }
    const body = asRecord(req.body);
    const repo = asString(body?.repo) ?? account;
    if (repo !== account) {
      sendJson(res, 401, { error: "AuthenticationRequired", message: "Authentication Required" });
      return;
    }
    const collection = asString(body?.collection) ?? "app.bsky.feed.post";
    const uri = `at://${repo}/${collection}/3kreply${state.createdRecords.length + 1}`;
    const cid = `bafyreireply${state.createdRecords.length + 1}`;
    state.createdRecords.push({ repo, collection, record: body?.record, uri, cid });
    sendJson(res, 200, { uri, cid });
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

function applySeed(state: AtprotoState, raw: Record<string, unknown>): void {
  const identityRaw = asRecord(raw.identity);
  if (identityRaw) {
    const did = asString(identityRaw.did);
    const handle = asString(identityRaw.handle);
    const pdsHost = asString(identityRaw.pdsHost);
    if (did && handle && pdsHost) {
      state.dids[did] = {
        did,
        handle,
        pdsHost,
        authServers: asStringArray(identityRaw.authServers),
        dnsTxt: asBoolean(identityRaw.dnsTxt),
        wellKnownDid: asBoolean(identityRaw.wellKnownDid),
        didWeb: asBoolean(identityRaw.didWeb),
      };
    }
  }
  const postRaw = asRecord(raw.post);
  if (postRaw) {
    const uri = asString(postRaw.uri);
    const cid = asString(postRaw.cid);
    const authorDid = asString(postRaw.authorDid);
    const authorHandle = asString(postRaw.authorHandle);
    const text = asString(postRaw.text);
    const indexedAt = asString(postRaw.indexedAt) ?? "2026-12-01T12:00:00.000Z";
    if (uri && cid && authorDid && authorHandle && text) {
      state.posts.unshift({ uri, cid, authorDid, authorHandle, text, indexedAt });
    }
  }
  const profileRaw = asRecord(raw.profile);
  if (profileRaw) {
    const did = asString(profileRaw.did);
    const handle = asString(profileRaw.handle);
    if (did && handle) {
      state.profiles[did] = {
        did,
        handle,
        displayName: asString(profileRaw.displayName) ?? handle,
        description: asString(profileRaw.description) ?? "",
      };
    }
  }
  const code = asString(raw.code);
  const codeDid = asString(raw.codeDid);
  if (code && codeDid) state.codes[code] = codeDid;
  const refuseToken = asString(raw.refuseToken);
  if (refuseToken && !state.refusedTokens.includes(refuseToken)) state.refusedTokens.push(refuseToken);
  const tangledIssuer = asString(raw.tangledIssuer);
  if (tangledIssuer) state.tangledIssuer = tangledIssuer;
}

function handleRequest(req: ParsedRequest, res: ServerResponse, ctx: EmulatorContext<AtprotoState>): void {
  const state = ctx.getState();
  const host = (ownGet(req.headers, "x-emulate-host") ?? "").toLowerCase();

  if (host === "cloudflare-dns.com" || req.pathname === "/dns-query") {
    handleDnsQuery(state, req, res);
    return;
  }
  if (host === "plc.directory" || req.pathname.startsWith("/did:")) {
    const did = decodeURIComponent(req.pathname.slice(1));
    const identity = ownGet(state.dids, did);
    if (!identity) {
      sendJson(res, 404, { message: "DID not found" });
      return;
    }
    sendJson(res, 200, didDocument(identity));
    return;
  }
  if (req.pathname === "/.well-known/did.json") {
    const targetHost = host || (ownGet(req.query, "host") ?? "");
    const identity = Object.values(state.dids).find((entry) => entry.didWeb === true && entry.handle === targetHost);
    if (!identity) {
      sendJson(res, 404, {});
      return;
    }
    sendJson(res, 200, didDocument(identity));
    return;
  }
  if (req.pathname === "/.well-known/atproto-did") {
    const targetHost = host || (ownGet(req.query, "host") ?? "");
    const identity = findByHandle(state, targetHost);
    if (!identity || identity.wellKnownDid !== true) {
      sendJson(res, 404, {});
      return;
    }
    sendBytes(res, 200, Buffer.from(`${identity.did}\n`, "utf8"), "text/plain; charset=utf-8");
    return;
  }
  if (
    host === "public.api.bsky.app" ||
    req.pathname.startsWith("/xrpc/app.bsky.") ||
    req.pathname === "/xrpc/com.atproto.identity.resolveHandle"
  ) {
    handlePublicApi(state, req, res);
    return;
  }
  if (
    req.pathname === "/.well-known/oauth-authorization-server" ||
    req.pathname === "/oauth/par" ||
    req.pathname === "/oauth/token"
  ) {
    handleAuthServer(state, req, res, host || "bsky.social");
    return;
  }
  if (
    req.pathname === "/.well-known/oauth-protected-resource" ||
    req.pathname === "/xrpc/com.atproto.repo.createRecord"
  ) {
    handleDataServer(state, req, res, host || atprotoDefaults.alicePdsHost);
    return;
  }
  sendJson(res, 404, { error: "not_found" });
}

export async function createAtprotoEmulator(options?: EmulatorOptions): Promise<AtprotoEmulator> {
  const server = await createEmulatorServer<AtprotoState>({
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
    seedIdentity: (identity, namespace) => {
      server.getState(namespace).dids[identity.did] = identity;
    },
    seedPost: (post, namespace) => {
      server.getState(namespace).posts.unshift(post);
    },
    seedProfile: (profile, namespace) => {
      server.getState(namespace).profiles[profile.did] = profile;
    },
    seedCode: (code, did, namespace) => {
      server.getState(namespace).codes[code] = did;
    },
  };
}
