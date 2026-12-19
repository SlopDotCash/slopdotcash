// spec/points/census.md, "A live collection spends at most 9,900 GraphQL cost points per rate-limit window, keeps a 100-point reserve and recollects a changed review census once within the same budget"
import type { Fetcher } from "@repo/platform/bindings";
import { Effect } from "effect";

interface Body {
  readonly query: string;
  readonly variables: { readonly ids?: ReadonlyArray<string> };
}

export interface Script {
  readonly limit?: number;
  readonly remaining?: number;
  readonly cost?: number;
  readonly delayMs?: (request: number) => number;
  readonly status?: (ids: ReadonlyArray<string>, request: number) => "answer" | "gateway" | "secondary" | "unreadable";
  readonly gone?: ReadonlySet<string>;
  readonly malformed?: ReadonlySet<string>;
}

export interface Parallel {
  readonly fetcher: Fetcher;
  readonly batches: Array<ReadonlyArray<string>>;
  inFlight: number;
  most: number;
  remaining: number;
  lowest: number;
  resetAt: number;
  recent: number;
}

export const repositoryId = "R_parallel";
const sha = "a".repeat(40);

function merged(id: string, malformed: boolean) {
  return {
    __typename: "PullRequest", id, state: "MERGED", number: Number(id.slice(3)), title: id, url: `https://github.com/ada/widgets/pull/${id.slice(3)}`, body: "",
    createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-02T00:00:00Z", lastEditedAt: null, mergedAt: malformed ? null : "2026-10-02T00:00:00Z", author: null,
    additions: 1, deletions: 0, baseRefName: "main", baseRefOid: sha, headRefOid: sha, repository: { id: repositoryId },
    commits: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
  };
}

/** @throws {never} */
export function parallelGithub(script: Script = {}): Parallel {
  const limit = script.limit ?? 10_000;
  const cost = script.cost ?? 1;
  const state: Parallel = {
    batches: [],
    inFlight: 0,
    most: 0,
    remaining: script.remaining ?? limit,
    lowest: limit,
    resetAt: Date.now() + 3_600_000,
    recent: 0,
    fetcher: {
      fetch: async (request) => {
        const { variables } = (await request.clone().json()) as Body;
        const ids = variables.ids ?? [];
        const index = state.batches.push(ids) - 1;
        state.inFlight += 1;
        state.most = Math.max(state.most, state.inFlight);
        state.recent = Math.max(state.recent, state.inFlight);
        const verdict = script.status?.(ids, index) ?? "answer";
        if (verdict === "answer") state.remaining -= cost;
        state.lowest = Math.min(state.lowest, state.remaining);
        const rateLimit = { cost, limit, remaining: state.remaining, resetAt: new Date(state.resetAt).toISOString() };
        await Effect.runPromise(Effect.sleep(script.delayMs?.(index) ?? 5));
        state.inFlight -= 1;
        if (verdict === "gateway") return new Response("<html>502</html>", { status: 502, headers: { "content-type": "text/html" } });
        if (verdict === "unreadable") return new Response(new Uint8Array([255]), { status: 200, headers: { "content-type": "application/json" } });
        if (verdict === "secondary") return Response.json({ message: "You have exceeded a secondary rate limit. Please wait a few minutes before you try again." }, { status: 403, headers: { "retry-after": "30" } });
        const errors = ids.flatMap((id, position) => (script.gone?.has(id) === true ? [{ type: "NOT_FOUND", path: ["nodes", position], message: "gone" }] : []));
        const nodes = ids.map((id) => (script.gone?.has(id) === true ? null : merged(id, script.malformed?.has(id) === true)));
        return Response.json({ data: { nodes, rateLimit }, ...(errors.length === 0 ? {} : { errors }) });
      },
    },
  };
  return state;
}
