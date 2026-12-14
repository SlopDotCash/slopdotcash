// spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"
import type { Handler } from "@repo/platform/testing";
import { type Request as WebRequest, Response as WebResponse } from "miniflare";

export interface Call {
  readonly at: string
  readonly status: number
  readonly dpop: string
  readonly authorization: string
  readonly form: Readonly<Record<string, string>>
  readonly json: unknown
}

export interface World {
  readonly calls: Array<Call>
  issued: number
  lifetime: number
  scope: string
  readonly refused: Set<string>
  tangledIssuer: string
}

export const issuer = "https://bsky.social"
export const charter = "did:plc:ebk3b5xh4mm67i7uyrrzg27t"
export const alice = `did:plc:${"a".repeat(24)}`
export const bob = `did:plc:${"b".repeat(24)}`
export const carol = `did:plc:${"c".repeat(24)}`
export const dave = `did:plc:${"d".repeat(24)}`
export const erin = "did:web:erin.example.com"
export const tangledAlice = `did:plc:${"t".repeat(24)}`
export const frank = `did:plc:${"f".repeat(24)}`
export const tangled = "https://tngl.sh"
export const aliceServer = "shiitake.us-east.host.bsky.network"
export const bobServer = "oyster.us-west.host.bsky.network"
export const post = { uri: `at://${charter}/app.bsky.feed.post/3kpost1`, cid: "bafyreicharterpost" }
export const authNonce = "auth-nonce-1"
export const dataNonce = "data-nonce-1"
export const hosts = ["bsky.social", "plc.directory", "public.api.bsky.app", "cloudflare-dns.com", "tngl.sh", "alice.tngl.sh", "carol.tngl.sh", "nobody.tngl.sh", "erin.example.com", aliceServer, bobServer]

const es256 = { name: "ECDSA", namedCurve: "P-256" } as const

function parts(token: string): readonly [string, string, string] {
  const [header = "", payload = "", signature = ""] = token.split(".")
  return [header, payload, signature]
}

function decoded(part: string): Readonly<Record<string, unknown>> {
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Readonly<Record<string, unknown>>
  } catch {
    return {}
  }
}

export async function clientKey(): Promise<string> {
  const pair = await crypto.subtle.generateKey(es256, true, ["sign", "verify"])
  return JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey))
}

function answer(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}) {
  return new WebResponse(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
}

function document(did: string, handle: string, server: string) {
  return { id: did, alsoKnownAs: [`at://${handle}`], service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: `https://${server}` }] }
}

const dnsRecords: Readonly<Record<string, string>> = { "_atproto.alice.bsky.social": alice, "_atproto.bob.example.com": bob, "_atproto.dave.example.com": dave }
const wellKnown: Readonly<Record<string, string>> = { "alice.tngl.sh": tangledAlice, "carol.tngl.sh": carol, "erin.example.com": erin }

function dns(url: URL) {
  const did = dnsRecords[url.searchParams.get("name") ?? ""]
  return answer(200, did === undefined ? { Status: 0 } : { Status: 0, Answer: [{ name: url.searchParams.get("name"), type: 16, data: `"did=${did}"` }] })
}

function handleHost(url: URL) {
  if (url.pathname === "/.well-known/did.json" && url.host === "erin.example.com") return answer(200, document(erin, "erin.example.com", "tngl.sh"))
  const did = wellKnown[url.host]
  return url.pathname === "/.well-known/atproto-did" && did !== undefined ? new WebResponse(`${did}\n`, { status: 200, headers: { "content-type": "text/plain" } }) : answer(404, {})
}

function granted(world: World, sub: string) {
  world.issued += 1
  return answer(200, { access_token: `access-${world.issued}`, token_type: "DPoP", refresh_token: `refresh-${world.issued}`, expires_in: world.lifetime, sub, scope: world.scope }, { "dpop-nonce": authNonce })
}

function token(world: World, form: Readonly<Record<string, string>>) {
  if (form.grant_type === "refresh_token") return form.refresh_token === `refresh-${world.issued}` ? granted(world, alice) : answer(400, { error: "invalid_grant" })
  if (form.code === "code-alice") return granted(world, alice)
  if (form.code === "code-bob") return granted(world, bob)
  if (form.code === "code-carol") return granted(world, carol)
  if (form.code === "code-tangled-alice") return granted(world, tangledAlice)
  return answer(400, { error: "invalid_grant" })
}

function directory(path: string) {
  if (path === `/${alice}`) return answer(200, document(alice, "alice.bsky.social", aliceServer))
  if (path === `/${bob}`) return answer(200, document(bob, "bob.example.com", bobServer))
  if (path === `/${carol}`) return answer(200, document(carol, "carol.tngl.sh", "tngl.sh"))
  if (path === `/${tangledAlice}`) return answer(200, document(tangledAlice, "alice.tngl.sh", "tngl.sh"))
  if (path === `/${dave}`) return answer(200, document(dave, "dave.example.com", "10.0.0.5"))
  if (path === `/${frank}`) return answer(200, { id: frank, alsoKnownAs: ["at://frank.tngl.sh"], service: [
    { id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://tngl.sh" },
    { id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: `https://${aliceServer}` },
  ] })
  return answer(404, {})
}

function publicApi(url: URL) {
  if (url.pathname === "/xrpc/app.bsky.feed.getAuthorFeed") {
    const parent = { uri: `at://${alice}/app.bsky.feed.post/3kalicepost`, cid: "bafyrealicepost" }
    const reposted = { uri: `at://${bob}/app.bsky.feed.post/3kbobreply`, cid: "bafyreibobreply", author: { did: bob, handle: "bob.example.com" }, record: { text: "Bob answered Alice.", reply: { root: parent, parent } }, indexedAt: "2026-12-01T09:00:00.000Z" }
    return answer(200, { feed: [
      { post: { ...post, author: { did: charter, handle: "charter.slop.cash" }, record: { text: "Charter shipped a release." }, indexedAt: "2026-12-01T10:00:00.000Z" } },
      { post: reposted, reply: { root: parent, parent }, reason: { $type: "app.bsky.feed.defs#reasonRepost" } },
    ] })
  }
  if (url.pathname === "/xrpc/app.bsky.feed.getPostThread") return answer(200, { thread: { replies: [] } })
  if (url.pathname === "/xrpc/com.atproto.identity.resolveHandle") return url.searchParams.get("handle") === "alice.bsky.social" ? answer(200, { did: alice }) : answer(400, {})
  return answer(404, {})
}

function dataServer(world: World, url: URL, authorization: string, nonce: unknown, json: unknown) {
  if (url.pathname === "/.well-known/oauth-protected-resource") {
    const named = url.host === aliceServer ? [issuer] : url.origin === tangled ? [world.tangledIssuer] : ["https://elsewhere.example", issuer]
    return answer(200, { resource: url.origin, authorization_servers: named })
  }
  if (url.pathname !== "/xrpc/com.atproto.repo.createRecord") return answer(404, {})
  if (nonce !== dataNonce) return answer(401, { error: "use_dpop_nonce" }, { "dpop-nonce": dataNonce, "www-authenticate": 'DPoP error="use_dpop_nonce"' })
  if (authorization !== `DPoP access-${world.issued}` || world.refused.has(authorization.slice("DPoP ".length))) return answer(401, { error: "InvalidToken" })
  const repo = typeof json === "object" && json !== null && "repo" in json ? String(json.repo) : alice
  return answer(200, { uri: `at://${repo}/app.bsky.feed.post/3kreply${world.calls.length}`, cid: "bafyreireply" })
}

function authorizationServer(world: World, url: URL, form: Readonly<Record<string, string>>, nonce: unknown) {
  if (url.pathname === "/.well-known/oauth-authorization-server") {
    const named = url.origin
    return answer(200, { issuer: named, pushed_authorization_request_endpoint: `${named}/oauth/par`, authorization_endpoint: `${named}/oauth/authorize`, token_endpoint: `${named}/oauth/token` })
  }
  if (nonce !== authNonce) return answer(400, { error: "use_dpop_nonce" }, { "dpop-nonce": authNonce })
  if (url.pathname === "/oauth/par") return answer(201, { request_uri: `urn:ietf:params:oauth:request_uri:req-${world.calls.length}`, expires_in: 299 }, { "dpop-nonce": authNonce })
  if (url.pathname === "/oauth/token") return token(world, form)
  return answer(404, {})
}

/** @throws {never} */
export function blueskyFake(world: World): Handler {
  return async (request: WebRequest) => {
    const url = new URL(request.url)
    const text = request.method === "GET" ? "" : await request.text()
    const type = request.headers.get("content-type") ?? ""
    const form = type.includes("x-www-form-urlencoded") ? Object.fromEntries(new URLSearchParams(text)) : {}
    const json: unknown = type.includes("json") ? JSON.parse(text) : undefined
    const dpop = request.headers.get("dpop") ?? ""
    const authorization = request.headers.get("authorization") ?? ""
    const nonce = decoded(parts(dpop)[1]).nonce
    const tangledServer = url.host === "tngl.sh" && url.pathname !== "/.well-known/oauth-protected-resource" && url.pathname !== "/xrpc/com.atproto.repo.createRecord"
    const response = url.host === "bsky.social" || tangledServer ? authorizationServer(world, url, form, nonce)
      : url.host === "plc.directory" ? directory(url.pathname)
      : url.host === "public.api.bsky.app" ? publicApi(url)
      : url.host === "cloudflare-dns.com" ? dns(url)
      : url.host.endsWith(".tngl.sh") || url.host === "erin.example.com" ? handleHost(url)
      : dataServer(world, url, authorization, nonce, json)
    world.calls.push({ at: `${request.method} ${url.host}${url.pathname}`, status: response.status, dpop, authorization, form, json })
    return response
  }
}
