// spec/app/index.md, "A counted link forwards to its page and passes its source on"

const home = "https://slop.cash/";
const name = "[A-Za-z0-9._-]{1,100}";
const source = "[a-z0-9-]{1,32}";
const listed = new RegExp(`^/list/(${name})/(${name})/?$`, "u");
const bet = new RegExp(`^/bet/(${source})/(${name})/(${name})/?$`, "u");
const go = new RegExp(`^/go/(${source})(/.*)?$`, "u");

const named = (value: string) => !/^\.+$/.test(value);

function form(owner: string, repo: string, from: string): string {
  const target = new URL("/projects/new", home);
  target.search = new URLSearchParams({ repo: `${owner}/${repo}`, src: from }).toString();
  return target.href;
}

/** @throws {never} */
export function countedLinkTarget(pathname: string, search: string): string | undefined {
  const [, listOwner, listRepo] = listed.exec(pathname) ?? [];
  if (listOwner !== undefined && listRepo !== undefined) return named(listOwner) && named(listRepo) ? form(listOwner, listRepo, "list") : undefined;
  const [, from, owner, repo] = bet.exec(pathname) ?? [];
  if (from !== undefined && owner !== undefined && repo !== undefined) return named(owner) && named(repo) ? form(owner, repo, from) : undefined;
  const [, channel, path] = go.exec(pathname) ?? [];
  if (channel === undefined) return undefined;
  const target = new URL(home);
  target.pathname = (path ?? "/").replace(/^\/+/u, "/");
  const kept = new URLSearchParams(search);
  kept.set("src", channel);
  target.search = kept.toString();
  return target.href;
}

/** @throws {never} */
export function countedLink(request: Request): Response | undefined {
  if (request.method !== "GET" && request.method !== "HEAD") return undefined;
  const { pathname, search } = new URL(request.url);
  const location = countedLinkTarget(pathname, search);
  return location === undefined ? undefined : new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
}
