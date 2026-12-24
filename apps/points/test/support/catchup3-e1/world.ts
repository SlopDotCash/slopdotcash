// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import type { Fetcher } from "@repo/platform/bindings";
import { type Seeded, fetcherOf as githubFetcher, repository } from "../u5/github.ts";
import { banFeed, penaltyPage, scripted } from "../u6/feeds.ts";

export const registryOrigin = "https://slop.cash";
export const acceptedReviewHistoryJson = `${JSON.stringify({ schemaVersion: "2", events: [], attributions: [] })}\n`;

const [owner, name] = repository.split("/");
const listing = {
  id: repository,
  displayName: "Widgets",
  githubUrl: `https://github.com/${repository}`,
  description: "The widgets source repository.",
  integrationBranch: "main",
};

function extraListing({ extra }: Seeded) {
  return extra === undefined ? [] : [{ ...listing, id: extra.repository, displayName: "Added", githubUrl: `https://github.com/${extra.repository}`, nodeId: extra.nodeId, aliases: [] }];
}

/** @throws {never} */
export function registryAnswer(world: Seeded) {
  return {
    schemaVersion: "1",
    projects: [{
      id: "widgets",
      name: "widgets",
      status: "active",
      listingTier: "community",
      authority: { repositoryId: repository, repositoryNodeId: world.repositoryNodeId, role: "admin", state: "verified", proof: "github-admin", reason: "fixture" },
      reward: { committedMinor: "500000000", monthlyCapMinor: "100000000", fundingState: "committed" },
      skill: { publishAtRoot: false },
      repositories: [...extraListing(world), { ...listing, aliases: [] }],
    }],
  };
}

/** @throws {never} */
export function repositoryRegistry(world: Seeded) {
  const registered = { ...listing, owner, name, projectId: "widgets", nodeId: world.repositoryNodeId, aliases: [] };
  const extra = extraListing(world).map((added) => ({ ...added, owner: added.id.split("/")[0], name: added.id.split("/")[1], projectId: "widgets" }));
  return { registered: [...extra, registered], targets: [...extra, registered], projects: [{ id: "widgets", skillSourcePath: "skills/widgets/SKILL.md" }] };
}

export interface Served {
  readonly fetcher: Fetcher;
  readonly seen: ReadonlyArray<{ readonly url: string }>;
}

/** @throws {never} */
export function served(world: Seeded): Served {
  const feeds = scripted();
  feeds.reply(`${registryOrigin}/api/v1/projects`, { json: registryAnswer(world), headers: { "x-slop-project-api-contract": "1" } });
  feeds.reply(`${registryOrigin}/api/v1/project-account-bans`, { json: banFeed([]) });
  feeds.reply(/^https:\/\/slopbot\.slop\.cash\/v1\/penalties\?/u, { json: penaltyPage("widgets", [], null) });
  const github = githubFetcher(world);
  return {
    seen: feeds.seen,
    fetcher: { fetch: (request) => (new URL(request.url).hostname === "api.github.com" ? github.fetch(request) : feeds.fetcher.fetch(request)) },
  };
}

/** @throws {never} */
export function withoutTraces(fetcher: Fetcher): Fetcher {
  const empty = new Map<string, object>([["/api/v1/trace-qualifications", { qualifications: [], nextCursor: null }], ["/api/v1/evaluation-pull-requests", { evaluations: [], nextCursor: null }]]);
  return {
    fetch: (request) => {
      const answer = empty.get(new URL(request.url).pathname);
      return answer === undefined ? fetcher.fetch(request) : Promise.resolve(Response.json(answer));
    },
  };
}
