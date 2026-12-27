// spec/points/localGitObjects.md, "A commit range GitHub cannot compare is listed from the local clone and every commit is still read from GitHub"
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import type { Fetcher } from "@repo/platform/bindings";

export const refusedRepositoryId = "R_refused";
const refusal = { message: "Server Error: Sorry, this diff is taking too long to generate.", errors: [{ resource: "Comparison", field: "diff", code: "not_available" }], status: "422" };

export interface Range {
  readonly root: string;
  readonly base: string;
  readonly head: string;
  readonly oids: ReadonlyArray<string>;
}

/** @throws {never} */
export function rangeClone(root: string, count: number): Range {
  const gitDir = `${root}/ada/widgets.git`;
  mkdirSync(`${root}/ada`, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (args: ReadonlyArray<string>, input?: string) => execFileSync("git", args, { env, input, encoding: "utf8", maxBuffer: 16_000_000 });
  git(["init", "--bare", "--quiet", gitDir]);
  const commits = Array.from({ length: count + 1 }, (_, index) => `commit refs/heads/main\nmark :${index + 1}\ncommitter Ada <ada@example.com> ${1_790_000_000 + index} +0000\ndata ${`c${index}`.length}\nc${index}\n${index === 0 ? "" : `from :${index}\n`}\n`);
  git(["--git-dir", gitDir, "fast-import", "--quiet"], commits.join(""));
  const [base = "", ...oids] = git(["--git-dir", gitDir, "rev-list", "--reverse", "main"]).trim().split("\n");
  return { root, base, head: oids.at(-1) ?? "", oids };
}

export interface Answers {
  readonly range: Range;
  readonly refuse: boolean;
  readonly foreign?: string;
}

/** @throws {never} */
export function refusedGithub({ range, refuse, foreign }: Answers) {
  const asked = { compare: 0, commits: 0 };
  const rateLimit = { cost: 1, limit: 10_000, remaining: 9_000, resetAt: new Date(Date.now() + 3_600_000).toISOString() };
  const person = (oid: string) => ({ login: oid === foreign ? "grace" : "ada", id: oid === foreign ? "U_grace" : "U_ada" });
  const commit = (oid: string) => {
    const { login, id } = person(oid);
    return { id: `C_${oid}`, oid, message: `message ${oid}`, parents: { totalCount: 1 }, author: { user: oid === foreign ? null : { __typename: "User", id, login, avatarUrl: `https://avatars/${login}`, url: `https://github.com/${login}` } } };
  };
  const compared = (oid: string) => {
    const { login, id } = person(oid);
    return { node_id: `C_${oid}`, sha: oid, parents: [{ sha: "0" }], commit: { message: `message ${oid}` }, author: { type: "User", node_id: id, login, avatar_url: `https://avatars/${login}`, html_url: `https://github.com/${login}` } };
  };
  const pull = (id: string) => {
    const long = id === "PR_1";
    return {
      __typename: "PullRequest", id, state: "MERGED", number: Number(id.slice(3)), title: id, url: `https://github.com/ada/widgets/pull/${id.slice(3)}`, body: "",
      createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z", lastEditedAt: null, mergedAt: "2026-12-02T00:00:00Z", author: null,
      additions: 1, deletions: 0, baseRefName: "main", baseRefOid: range.base, headRefOid: range.head, repository: { id: refusedRepositoryId, nameWithOwner: "ada/widgets", isPrivate: false }, mergeCommit: null,
      commits: long
        ? { totalCount: range.oids.length, pageInfo: { hasNextPage: true, endCursor: "100" }, nodes: range.oids.slice(0, 100).map((oid) => ({ commit: commit(oid) })) }
        : { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
    };
  };
  const fetcher: Fetcher = {
    fetch: async (request) => {
      const url = new URL(request.url);
      if (url.pathname.includes("/compare/")) {
        asked.compare += 1;
        if (refuse) return Response.json(refusal, { status: 422 });
        const page = Number(url.searchParams.get("page"));
        return Response.json({ total_commits: range.oids.length, base_commit: { sha: range.base }, commits: range.oids.slice((page - 1) * 100, page * 100).map(compared) });
      }
      if (url.pathname.endsWith("/commits")) {
        asked.commits += 1;
        const at = range.oids.indexOf(url.searchParams.get("sha") ?? "");
        return Response.json([...range.oids.slice(Math.max(0, at - 98), at + 1), "f".repeat(40)].reverse().map(compared));
      }
      const { query, variables } = (await request.json()) as { readonly query: string; readonly variables: { readonly ids?: ReadonlyArray<string> } };
      const ids = variables.ids ?? [];
      if (query.includes("LeaderboardOutcomeCommitLines")) return Response.json({ data: { nodes: ids.map((id) => ({ __typename: "Commit", id, oid: id.slice(2), additions: 2, deletions: 1, repository: { id: refusedRepositoryId } })), rateLimit } });
      return Response.json({ data: { nodes: ids.map(pull), rateLimit } });
    },
  };
  return { fetcher, asked };
}
