// spec/points/census.md, "A delta reads every item that search, the event log, the open list or the dirty list names as changed since the base, and every item a base record relates to one"
import type { Fetcher } from "@repo/platform/bindings";
import { served } from "../catchup3-e1/world.ts";
import { type Seeded, repository } from "../u5/github.ts";

export interface LogEntry {
  readonly seq: number;
  readonly event: string;
  readonly action: string;
  readonly repositoryNodeId?: string;
  readonly repository: string;
  readonly itemNumber: number;
  readonly nodeIds: ReadonlyArray<string>;
  readonly receivedAt: string;
}

export interface DeltaWorld {
  readonly events: LogEntry[];
  logDown: boolean;
  logFailures: number;
  openCountBumps: number;
  readonly fetcher: Fetcher;
}

interface GraphqlBody { readonly query: string }

/** @throws {never} */
export function deltaWorld(world: Seeded): DeltaWorld {
  const inner = served(world).fetcher;
  const state: DeltaWorld = {
    events: [],
    logDown: false,
    logFailures: 0,
    openCountBumps: 0,
    fetcher: {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.hostname === "slopbot.slop.cash" && url.pathname === "/v1/github-events") {
          if (state.logFailures > 0) {
            state.logFailures -= 1;
            return new Response("down", { status: 503 });
          }
          if (state.logDown) return new Response("down", { status: 503 });
          const after = Number(url.searchParams.get("after") ?? "0");
          const newest = state.events.reduce((most, event) => Math.max(most, event.seq), 0);
          return new Response(JSON.stringify({ events: state.events.filter((event) => event.seq > after), newest }), { status: 200, headers: { "content-type": "application/json" } });
        }
        if (state.openCountBumps > 0 && request.method === "POST" && url.pathname.endsWith("/graphql")) {
          const body = (await request.clone().json()) as GraphqlBody;
          if (body.query.includes("LeaderboardOpenPullRequestReferences")) {
            state.openCountBumps -= 1;
            const response = await inner.fetch(request);
            const payload = (await response.json()) as { data: { repository: { pullRequests: { totalCount: number } } } };
            payload.data.repository.pullRequests.totalCount += 1;
            return new Response(JSON.stringify(payload), { status: response.status, headers: { "content-type": "application/json" } });
          }
        }
        return inner.fetch(request);
      },
    },
  };
  return state;
}

/** @throws {Error} */
export function touch(world: Seeded, number: number, at: string): void {
  world.fake.world.touch(world.fake.world.item(repository, number), at);
}

/** @throws {Error} */
export function closeQuietly(world: Seeded, number: number, closedAt: string): void {
  const item = world.fake.world.item(repository, number) as { state: string; closedAt: string | null };
  item.state = "closed";
  item.closedAt = closedAt;
}

/** @throws {Error} */
export function openItems(world: Seeded): { readonly pull: number; readonly issue: number } {
  const pull = world.fake.world.addPull({ repo: repository, author: "linus", title: "Open change", commits: [world.commits.linus], headSha: world.commits.linus, headRef: "open" });
  const issue = world.fake.world.addIssue({ repo: repository, author: "grace", title: "Open issue" });
  return { pull, issue };
}

/** @throws {Error} */
export function mergedPull(world: Seeded, title: string, mergedAt: string): number {
  return world.fake.world.addPull({ repo: repository, author: "grace", title, mergedAt, commits: [world.commits.grace], headSha: world.commits.grace, headRef: title.toLowerCase().replaceAll(" ", "-") });
}

/** @throws {Error} */
export function branchedPull(world: Seeded, branch: string, lines: number, mergedAt: string): string {
  const fake = world.fake.world;
  const listed = fake.repo(repository);
  const base = listed.branches.get(listed.defaultBranch) ?? "";
  const path = `src/${branch}.ts`;
  const text = (count: number) => Array.from({ length: count }, (_, index) => `${branch} ${index}\n`).join("");
  const patch = fake.addCommit(repository, { branch, parents: [base], author: "grace", files: { [path]: text(1) } });
  const tested = fake.addCommit(repository, { branch, parents: [patch], author: "grace", files: { [path]: text(lines) } });
  const accepted = fake.addCommit(repository, { parents: [base, tested], author: "ada", files: { [path]: text(lines) } });
  const number = fake.addPull({
    repo: repository, author: "grace", title: `Submit ${branch}`, mergedAt, commits: [patch, tested], headSha: tested, headRef: branch, mergeCommit: accepted,
    files: [{ path, additions: lines, deletions: 0, status: "added" }],
  });
  return fake.pull(repository, number).nodeId;
}

/** @throws {never} */
export function nodeIdOf(world: Seeded, number: number): string {
  return world.fake.world.findRepo(repository)?.items.get(number)?.nodeId ?? "";
}

/** @throws {Error} */
export function editBody(world: Seeded, number: number, body: string, at: string): void {
  const item = world.fake.world.item(repository, number) as { body: string };
  item.body = body;
  world.fake.world.touch(world.fake.world.item(repository, number), at);
}

/** @throws {never} */
export function recordingProbes(inner: Fetcher): { readonly fetcher: Fetcher; readonly probes: Array<ReadonlyArray<string>> } {
  const probes: Array<ReadonlyArray<string>> = [];
  return {
    probes,
    fetcher: {
      fetch: async (request) => {
        if (request.method === "POST" && new URL(request.url).pathname.endsWith("/graphql")) {
          const body = (await request.clone().json()) as { readonly query: string; readonly variables?: { readonly ids?: ReadonlyArray<string> } };
          if (body.query.includes("LeaderboardDeltaNodeStates")) probes.push([...(body.variables?.ids ?? [])]);
        }
        return inner.fetch(request);
      },
    },
  };
}

interface NodeBatch {
  readonly query: string;
  readonly variables: { readonly ids: ReadonlyArray<string> };
}

/** @throws {never} */
export function commentNodes(inner: Fetcher, live: string, deleted: string): Fetcher {
  return {
    fetch: async (request) => {
      if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/graphql")) return inner.fetch(request);
      const body = (await request.clone().json()) as NodeBatch;
      if (!body.query.includes("LeaderboardDeltaNodeStates")) return inner.fetch(request);
      const { ids } = body.variables;
      const others = ids.filter((id) => id !== live && id !== deleted);
      const response = await inner.fetch(new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify({ ...body, variables: { ...body.variables, ids: others } }) }));
      const payload = (await response.json()) as { readonly data: { readonly nodes: ReadonlyArray<unknown> } };
      const selectsId = /nodes\(ids: \$ids\) \{\s*__typename\s+id\s/u.test(body.query);
      const comment = { __typename: "IssueComment", ...(selectsId ? { id: live } : {}) };
      const nodes = ids.map((id) => (id === deleted ? null : id === live ? comment : payload.data.nodes[others.indexOf(id)]));
      const errors = ids.flatMap((id, index) => (id === deleted ? [{ type: "NOT_FOUND", path: ["nodes", index], message: `Could not resolve to a node with the global id of '${id}'.` }] : []));
      return Response.json({ ...payload, data: { ...payload.data, nodes }, ...(errors.length === 0 ? {} : { errors }) });
    },
  };
}
