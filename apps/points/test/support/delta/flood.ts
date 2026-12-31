// spec/points/census.md, "A tolerant collection counts an unmerged pull request it cannot credit and reads it in full only when something can depend on it"
import type { Fetcher } from "@repo/platform/bindings";
import { touch } from "./world.ts";
import { type Seeded, repository } from "../u5/github.ts";

interface IdsBody {
  readonly query: string;
  readonly variables?: { readonly ids?: ReadonlyArray<string> };
}

const createdAt = "2026-11-01T00:00:00.000Z";

/** @throws {Error} */
export function closedFlood(world: Seeded, count: number, closedAt: string): ReadonlyArray<string> {
  return Array.from({ length: count }, (_, index) => {
    const number = world.fake.world.addPull({ repo: repository, author: "linus", title: `Flood ${index}`, state: "closed", createdAt, closedAt, commits: [world.commits.linus], headSha: world.commits.linus, headRef: `flood-${index}` });
    if (index % 3 === 0) world.fake.world.addReview(repository, number, { author: "ada", state: "CHANGES_REQUESTED", body: `The submitted change ${index} does not build on the current branch.`, submittedAt: new Date(Date.parse(closedAt) - 3_600_000).toISOString() });
    if (index % 5 === 0) world.fake.world.addComment(repository, number, { author: "grace", body: `Closing number ${index}, nothing to merge here.` });
    return world.fake.world.pull(repository, number).nodeId;
  });
}

/** @throws {Error} */
export function openFlood(world: Seeded, count: number, updatedAt: (index: number) => string): ReadonlyArray<string> {
  return Array.from({ length: count }, (_, index) => {
    const number = world.fake.world.addPull({ repo: repository, author: "linus", title: `Open ${index}`, createdAt, commits: [world.commits.linus], headSha: world.commits.linus, headRef: `open-${index}` });
    world.fake.world.touch(world.fake.world.item(repository, number), updatedAt(index));
    return world.fake.world.pull(repository, number).nodeId;
  });
}

/** @throws {Error} */
export function reviewedClosed(world: Seeded, closedAt: string): { readonly id: string; readonly number: number; readonly reviewId: string; readonly closedAt: string } {
  const number = world.fake.world.addPull({ repo: repository, author: "linus", title: "Reviewed and closed", state: "closed", createdAt, closedAt, commits: [world.commits.linus], headSha: world.commits.linus, headRef: "reviewed" });
  const review = world.fake.world.addReview(repository, number, { author: "ada", state: "APPROVED", body: "Verified the review evidence against the submitted change.", submittedAt: new Date(Date.parse(closedAt) - 3_600_000).toISOString() });
  world.fake.world.addTimelineEvent(repository, number, { event: "closed", actor: "grace", createdAt: closedAt });
  return { id: world.fake.world.pull(repository, number).nodeId, number, reviewId: `PRR_kwDO${review.toString(36)}`, closedAt };
}

/** @throws {never} */
export function detailsAsked(): { readonly details: ReadonlySet<string>; readonly countedQueries: () => number; readonly wrap: (inner: Fetcher) => Fetcher } {
  const details = new Set<string>();
  let counted = 0;
  return {
    details,
    countedQueries: () => counted,
    wrap: (inner) => ({
      fetch: async (request) => {
        if (request.method === "POST" && new URL(request.url).pathname.endsWith("/graphql")) {
          const body = (await request.clone().json()) as IdsBody;
          if (body.query.includes("LeaderboardCountedPullRequests")) counted += 1;
          if (body.query.includes("LeaderboardPullRequestDetails")) for (const id of body.variables?.ids ?? []) details.add(id);
        }
        return inner.fetch(request);
      },
    }),
  };
}

/** @throws {never} */
export function withoutDetails(inner: Fetcher, hidden: string): Fetcher {
  return {
    fetch: async (request) => {
      if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/graphql")) return inner.fetch(request);
      const body = (await request.clone().json()) as IdsBody;
      const ids = body.variables?.ids ?? [];
      if (!body.query.includes("LeaderboardPullRequestDetails") || !ids.includes(hidden)) return inner.fetch(request);
      const others = ids.filter((id) => id !== hidden);
      const response = await inner.fetch(new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify({ ...body, variables: { ...body.variables, ids: others } }) }));
      const payload = (await response.json()) as { readonly data: { readonly nodes: ReadonlyArray<unknown> } };
      const nodes = ids.map((id) => (id === hidden ? null : payload.data.nodes[others.indexOf(id)]));
      return Response.json({ ...payload, data: { ...payload.data, nodes }, errors: [{ type: "NOT_FOUND", path: ["nodes", ids.indexOf(hidden)], message: `Could not resolve to a node with the global id of '${hidden}'.` }] });
    },
  };
}

/** @throws {never} */
export function reclosed(inner: Fetcher, id: string, closedAt: string): Fetcher {
  return {
    fetch: async (request) => {
      const response = await inner.fetch(request.clone());
      if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/graphql")) return response;
      const body = (await request.json()) as IdsBody;
      const ids = body.variables?.ids ?? [];
      if (!body.query.includes("LeaderboardPullRequestDetails") || !ids.includes(id)) return response;
      const payload = (await response.json()) as { readonly data: { readonly nodes: ReadonlyArray<object> } };
      return Response.json({ ...payload, data: { ...payload.data, nodes: payload.data.nodes.map((node, index) => (ids[index] === id ? { ...node, closedAt, updatedAt: closedAt } : node)) } });
    },
  };
}

/** @throws {never} */
export function answeredLate(inner: Fetcher, world: Seeded, target: { readonly id: string; readonly number: number }, at: string): Fetcher {
  let acted = false;
  return {
    fetch: async (request) => {
      if (!acted && request.method === "POST" && new URL(request.url).pathname.endsWith("/graphql")) {
        const body = (await request.clone().json()) as IdsBody;
        if (body.query.includes("LeaderboardPullRequestDetails") && (body.variables?.ids ?? []).includes(target.id)) {
          acted = true;
          world.fake.world.addComment(repository, target.number, { author: "grace", body: "A late remark.", createdAt: at });
          world.fake.world.addReview(repository, target.number, { author: "ada", state: "COMMENTED", body: "A late review.", submittedAt: at });
          touch(world, target.number, at);
        }
      }
      return inner.fetch(request);
    },
  };
}

/** @throws {never} */
export function understatedMentionTotals(inner: Fetcher): Fetcher {
  return {
    fetch: async (request) => {
      const response = await inner.fetch(request.clone());
      if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/graphql")) return response;
      const body = (await request.json()) as IdsBody;
      if (!body.query.includes("LeaderboardCountedPullRequests")) return response;
      const payload = (await response.json()) as { readonly data: { readonly nodes: ReadonlyArray<{ readonly comments?: object; readonly reviews?: object } | null> } };
      const nodes = payload.data.nodes.map((node) => node === null ? node : {
        ...node,
        ...(node.comments === undefined ? {} : { comments: { ...node.comments, totalCount: -1 } }),
        ...(node.reviews === undefined ? {} : { reviews: { ...node.reviews, totalCount: -1 } }),
      });
      return Response.json({ ...payload, data: { ...payload.data, nodes } });
    },
  };
}
