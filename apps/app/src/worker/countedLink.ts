// spec/app/index.md, "A counted link forwards to its page and passes its source on"

const home = "https://slop.cash/";
const ownerName = "[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}";
const repoName = "[A-Za-z0-9._-]{1,100}";
const source = "[a-z0-9][a-z0-9-]{0,31}";
const listed = new RegExp(`^/list/(${ownerName})/(${repoName})/?$`, "u");
const bet = new RegExp(`^/bet/(${source})/(${ownerName})/(${repoName})/?$`, "u");
const go = new RegExp(`^/go/(${source})(/.*)?$`, "u");

function form(owner: string, repo: string, from: string): string {
  const target = new URL("/projects/new", home);
  target.search = new URLSearchParams({ repo: `${owner}/${repo}`, src: from }).toString();
  return target.href;
}

/** @throws {never} */
export function countedLinkTarget(pathname: string, search: string): string | undefined {
  const [, listOwner, listRepo] = listed.exec(pathname) ?? [];
  if (listOwner !== undefined && listRepo !== undefined && listRepo !== "." && listRepo !== "..") return form(listOwner, listRepo, "list");
  const [, from, owner, repo] = bet.exec(pathname) ?? [];
  if (from !== undefined && owner !== undefined && repo !== undefined && repo !== "." && repo !== "..") return form(owner, repo, from);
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
