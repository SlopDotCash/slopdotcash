// spec/points/census.md, "Pages follow the cursor chain and a changed count stops the pass"
import type { Fetcher } from "@repo/platform/bindings";

interface GraphqlBody {
  readonly query: string;
  readonly variables?: Record<string, unknown>;
}

export const serviceDown: Fetcher = { fetch: () => Promise.resolve(new Response("down", { status: 503 })) };

type Rewrite = (body: GraphqlBody, data: Record<string, unknown>) => Record<string, unknown> | undefined;

/** @throws {never} */
function rewritten(inner: Fetcher, request: (body: GraphqlBody) => GraphqlBody | undefined, rewrite: Rewrite): Fetcher {
  return {
    fetch: async (incoming) => {
      if (incoming.method !== "POST" || !new URL(incoming.url).pathname.endsWith("/graphql")) return inner.fetch(incoming);
      const body = (await incoming.clone().json()) as GraphqlBody;
      const sent = request(body);
      if (sent === undefined) return inner.fetch(incoming);
      const response = await inner.fetch(new Request(incoming.url, { method: "POST", headers: incoming.headers, body: JSON.stringify(sent) }));
      const payload = (await response.json()) as { data?: Record<string, unknown> } & Record<string, unknown>;
      const data = payload.data === undefined ? undefined : rewrite(sent, payload.data);
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      return new Response(JSON.stringify(data === undefined ? payload : { ...payload, data }), { status: response.status, headers });
    },
  };
}

/** @throws {never} */
export function searchCountDrift(inner: Fetcher): Fetcher {
  return rewritten(
    inner,
    (body) => ((body.query.includes("LeaderboardSearchReferences") || body.query.includes("LeaderboardSearchIds")) ? { ...body, variables: { ...body.variables, pageSize: 1 } } : undefined),
    (body, data) => {
      if (body.variables?.["after"] === null || body.variables?.["after"] === undefined) return undefined;
      const search = data["search"] as { readonly issueCount: number };
      return { ...data, search: { ...search, issueCount: search.issueCount + 1 } };
    },
  );
}

/** @throws {never} */
export function openCountDrift(inner: Fetcher): Fetcher {
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardOpenPullRequestReferences") ? body : undefined),
    (_body, data) => {
      const repository = data["repository"] as { readonly pullRequests: { readonly totalCount: number } };
      return { ...data, repository: { ...repository, pullRequests: { ...repository.pullRequests, totalCount: repository.pullRequests.totalCount + 1 } } };
    },
  );
}

/** @throws {never} */
export function reviewCountDrift(inner: Fetcher): Fetcher {
  let calls = 0;
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardReviewedPullRequestReferences") ? body : undefined),
    (_body, data) => {
      calls += 1;
      if (calls === 1) return undefined;
      const nodes = data["nodes"] as ReadonlyArray<{ readonly reviews: { readonly totalCount: number } } | null>;
      return { ...data, nodes: nodes.map((node) => (node === null ? null : { ...node, reviews: { ...node.reviews, totalCount: node.reviews.totalCount + 1 } })) };
    },
  );
}

/** @throws {never} */
export function mergedWhileHydrating(inner: Fetcher, id: string): Fetcher {
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardPullRequestDetails") && ((body.variables?.["ids"] ?? []) as ReadonlyArray<string>).includes(id) ? body : undefined),
    (_body, data) => {
      const nodes = data["nodes"] as ReadonlyArray<Record<string, unknown> | null>;
      return { ...data, nodes: nodes.map((node) => (node === null || node["id"] !== id ? node : { ...node, state: "MERGED", mergedAt: node["closedAt"] })) };
    },
  );
}

/** @throws {never} */
export function replayingFeeds(inner: Fetcher): Fetcher {
  const answers = new Map<string, { readonly body: string; readonly status: number; readonly headers: Headers }>();
  return {
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method !== "GET" || url.hostname === "api.github.com" || url.pathname === "/v1/github-events") return inner.fetch(request);
      const kept = answers.get(request.url);
      if (kept !== undefined) return new Response(kept.body, { status: kept.status, headers: kept.headers });
      const response = await inner.fetch(request);
      const body = await response.text();
      if (response.status < 500) answers.set(request.url, { body, status: response.status, headers: new Headers(response.headers) });
      return new Response(body, { status: response.status, headers: response.headers });
    },
  };
}

/** @throws {never} */
export function pullChangingWhileRead(inner: Fetcher, id: string, times: number): Fetcher {
  let left = times;
  return rewritten(
    inner,
    (body) => ((body.query.includes("LeaderboardPullRequestDetails") || body.query.includes("LeaderboardMergedPullRequestReviews")) && ((body.variables?.["ids"] ?? []) as ReadonlyArray<string>).includes(id) ? body : undefined),
    (_body, data) => {
      if (left <= 0) return undefined;
      left -= 1;
      const nodes = data["nodes"] as ReadonlyArray<Record<string, unknown> | null>;
      return { ...data, nodes: nodes.map((node) => {
        if (node === null || node["id"] !== id) return node;
        const comments = node["comments"] as { readonly totalCount: number };
        return { ...node, comments: { ...comments, totalCount: comments.totalCount + 1 } };
      }) };
    },
  );
}

/** @throws {never} */
export function commitsChangingWhileRead(inner: Fetcher, times: number): Fetcher {
  let left = times;
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardOutcomeCommits(") ? body : undefined),
    (_body, data) => {
      if (left <= 0) return undefined;
      left -= 1;
      const node = data["node"] as Record<string, unknown>;
      return { ...data, node: { ...node, baseRefName: "moved-while-read" } };
    },
  );
}

type NodeChange = (node: Record<string, unknown>) => Record<string, unknown>;

/** @throws {never} */
function nodeChanging(inner: Fetcher, queries: ReadonlyArray<string>, id: string, times: number, change: NodeChange): Fetcher {
  let left = times;
  return rewritten(
    inner,
    (body) => (queries.some((query) => body.query.includes(query)) && ((body.variables?.["ids"] ?? []) as ReadonlyArray<string>).includes(id) ? body : undefined),
    (_body, data) => {
      if (left <= 0) return undefined;
      left -= 1;
      const nodes = data["nodes"] as ReadonlyArray<Record<string, unknown> | null>;
      return { ...data, nodes: nodes.map((node) => (node === null || node["id"] !== id ? node : change(node))) };
    },
  );
}

/** @throws {never} */
export function issueChangingWhileRead(inner: Fetcher, id: string, times: number): Fetcher {
  return nodeChanging(inner, ["LeaderboardIssueDetails"], id, times, (node) => {
    const comments = node["comments"] as { readonly totalCount: number };
    return { ...node, comments: { ...comments, totalCount: comments.totalCount + 1 } };
  });
}

/** @throws {never} */
export function reopenedWhileRead(inner: Fetcher, id: string, times: number): Fetcher {
  return nodeChanging(inner, ["LeaderboardPullRequestDetails"], id, times, (node) => ({ ...node, state: "OPEN", closedAt: null }));
}

/** @throws {never} */
export function mergedWithoutMergeTime(inner: Fetcher, id: string): Fetcher {
  return nodeChanging(inner, ["LeaderboardPullRequestDetails", "LeaderboardMergedPullRequestReviews"], id, 1000, (node) => ({ ...node, mergedAt: null }));
}

/** @throws {never} */
export function reviewCensusUnreadable(inner: Fetcher, id: string): Fetcher {
  return nodeChanging(inner, ["LeaderboardReviewedPullRequestReferences"], id, 1000, (node) => ({ ...node, updatedAt: "not a time" }));
}

/** @throws {never} */
export function searchResultUnreadable(inner: Fetcher, id: string): Fetcher {
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardSearchReferences") ? body : undefined),
    (_body, data) => {
      const search = data["search"] as { readonly nodes: ReadonlyArray<Record<string, unknown>> };
      return { ...data, search: { ...search, nodes: search.nodes.map((node) => (node["id"] === id ? { ...node, mergedAt: null } : node)) } };
    },
  );
}

/** @throws {never} */
export function searchResultUnidentified(inner: Fetcher, id: string): Fetcher {
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardSearchReferences") || body.query.includes("LeaderboardSearchIds") ? body : undefined),
    (_body, data) => {
      const search = data["search"] as { readonly nodes: ReadonlyArray<Record<string, unknown>> };
      return { ...data, search: { ...search, nodes: search.nodes.map((node) => (node["id"] === id ? { ...node, id: "" } : node)) } };
    },
  );
}

/** @throws {never} */
export function commitStatisticsUnreadable(inner: Fetcher, commitId: string): Fetcher {
  return nodeChanging(inner, ["LeaderboardOutcomeCommitLines"], commitId, 1000, (node) => ({ ...node, additions: -1 }));
}

/** @throws {never} */
export function renamedWhileRead(inner: Fetcher, login: string, renamed: string): Fetcher {
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardIssueDetails") ? body : undefined),
    (_body, data) => JSON.parse(JSON.stringify(data).replaceAll(`"login":"${login}"`, `"login":"${renamed}"`)) as Record<string, unknown>,
  );
}

/** @throws {never} */
export function headChangesDuringReviews(inner: Fetcher, id: string): Fetcher {
  const forced = nodeChanging(inner, ["LeaderboardPullRequestDetails", "LeaderboardMergedPullRequestReviews"], id, 1, (node) => {
    const reviews = node["reviews"] as Record<string, unknown>;
    return { ...node, reviews: { ...reviews, pageInfo: { hasNextPage: true, endCursor: btoa("cursor:0") } } };
  });
  return rewritten(
    forced,
    (body) => ((body.query.includes("LeaderboardMoreReviews(") || body.query.includes("LeaderboardMoreFormalReviews(")) && body.variables?.["id"] === id ? body : undefined),
    (_body, data) => ({ ...data, node: { ...(data["node"] as Record<string, unknown>), headRefOid: "f".repeat(40) } }),
  );
}

/** @throws {never} */
export function searchCountDriftOnce(inner: Fetcher): Fetcher {
  let left = 1;
  return rewritten(
    inner,
    (body) => ((body.query.includes("LeaderboardSearchReferences") || body.query.includes("LeaderboardSearchIds")) ? { ...body, variables: { ...body.variables, pageSize: 1 } } : undefined),
    (body, data) => {
      if (left <= 0 || body.variables?.["after"] === null || body.variables?.["after"] === undefined) return undefined;
      left -= 1;
      const search = data["search"] as { readonly issueCount: number };
      return { ...data, search: { ...search, issueCount: search.issueCount + 1 } };
    },
  );
}

/** @throws {never} */
export function itemsGone(inner: Fetcher, gone: ReadonlyArray<string>, query: string, from = 1): Fetcher {
  let seen = 0;
  return {
    fetch: async (incoming) => {
      if (incoming.method !== "POST" || !new URL(incoming.url).pathname.endsWith("/graphql")) return inner.fetch(incoming);
      const body = (await incoming.clone().json()) as GraphqlBody;
      const { ids, id } = (body.variables ?? {}) as { readonly ids?: ReadonlyArray<string>; readonly id?: string };
      const named = ids ?? (id === undefined ? [] : [id]);
      if (body.query.includes(`${query}(`)) seen += 1;
      if (seen < from || !named.some((node) => gone.includes(node))) return inner.fetch(incoming);
      const rateLimit = { cost: 1, limit: 5000, remaining: 4999, resetAt: "2099-01-01T00:00:00Z" };
      const lost = (node: string, path: ReadonlyArray<unknown>) => ({ type: "NOT_FOUND", path, message: `Could not resolve to a node with the global id of '${node}'` });
      if (ids === undefined) return Response.json({ data: { node: null, rateLimit }, errors: [lost(named[0] ?? "", ["node"])] });
      return Response.json({ data: { nodes: ids.map((node) => (gone.includes(node) ? null : { id: node })), rateLimit }, errors: ids.flatMap((node, index) => (gone.includes(node) ? [lost(node, ["nodes", index])] : [])) });
    },
  };
}

/** @throws {never} */
export function repositoryLost(inner: Fetcher): Fetcher {
  let calls = 0;
  return rewritten(
    inner,
    (body) => (body.query.includes("LeaderboardPreflight(") ? body : undefined),
    (_body, data) => {
      calls += 1;
      return calls === 1 ? undefined : { ...data, repository: null };
    },
  );
}
