// spec/settlement/asiNovemberCloseout.md, "Story: Close ASI's November pool early from one reviewed import"; spec/settlement/unsafeDestinations.md, "Story: Keep accepted cycle files and unsafe-destination evidence on a trusted base"
import type { GitHubFake } from "@repo/platform/testing/github";
import { sha256Of } from "@repo/platform/git/bytes";
import { journalText, type Journal } from "@repo/points/kernels/records/canonical";

export interface Reachable {
  readonly hub: GitHubFake;
  readonly requests: string[];
  readonly published: Uint8Array<ArrayBuffer>;
  readonly routes?: ReadonlyMap<string, () => Response>;
}

/** @throws {never} */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** @throws {never} */
export function closeoutFetch(world: Reachable): typeof globalThis.fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    world.requests.push(`${url.host}${url.pathname}`);
    const route = world.routes?.get(`${url.host}${url.pathname}`);
    if (route !== undefined) return route();
    if (url.host === "slop.cash" && url.pathname === "/data/leaderboard.json") return new Response(world.published, { status: 200, headers: { "content-type": "application/json" } });
    if (url.host === "api.github.com") return world.hub.fetch(request);
    return new Response("not found", { status: 404 });
  };
}

function receiptArchive(receipt: unknown): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const name = encoder.encode("receipt.json");
  const data = encoder.encode(JSON.stringify(receipt));
  const directory = 30 + name.length + data.length;
  const end = directory + 46 + name.length;
  const archive = new Uint8Array(end + 22);
  const bytes = new DataView(archive.buffer);
  bytes.setUint32(0, 0x04034b50, true);
  bytes.setUint32(18, data.length, true);
  bytes.setUint32(22, data.length, true);
  bytes.setUint16(26, name.length, true);
  archive.set(name, 30);
  archive.set(data, 30 + name.length);
  bytes.setUint32(directory, 0x02014b50, true);
  bytes.setUint32(directory + 20, data.length, true);
  bytes.setUint32(directory + 24, data.length, true);
  bytes.setUint16(directory + 28, name.length, true);
  archive.set(name, directory + 46);
  bytes.setUint32(end, 0x06054b50, true);
  bytes.setUint16(end + 8, 1, true);
  bytes.setUint16(end + 10, 1, true);
  bytes.setUint32(end + 12, end - directory, true);
  bytes.setUint32(end + 16, directory, true);
  return archive;
}

export function octoberReviewRoutes(journal: Journal, repository: string, repositoryId: number, sourceCommit: string, receipt: unknown) {
  const batch = sha256Of(journalText(journal));
  const routes = new Map<string, () => Response>();
  const sequenced = journal.revisions.map((revision, sequence) => ({ sequence, revision }));
  const shards = Array.from({ length: 16 }, (_, index) => {
    const shard = index.toString(16);
    const path = `/data/points/${shard}.json`;
    const rows = sequenced.filter(({ revision }) => revision.award.key.startsWith(shard));
    const body = JSON.stringify(rows);
    routes.set(`slop.cash${path}`, () => new Response(body));
    return { path, sha256: sha256Of(body), count: rows.length };
  });
  const { schemaVersion, ruleVersion, generatedAt, revisions, coverage } = journal;
  routes.set("slop.cash/data/points.json", () => jsonResponse({ schemaVersion, ruleVersion, generatedAt, coverage, revisionCount: revisions.length, shards }));
  routes.set("slop.cash/api/v1/points/journal", () => jsonResponse({ batch, generatedAt, coverage, revisions, total: revisions.length, next: null }));

  const archive = receiptArchive(receipt);
  const actions = `api.github.com/repos/${repository}/actions`;
  const workflow = ".github/workflows/reviewed-historical-points.yml";
  const identity = { id: repositoryId, full_name: repository };
  const attempt = `${actions}/runs/41/attempts/2`;
  const success = { status: "completed", conclusion: "success" };
  const artifact = `${actions}/artifacts/77`;
  const download = "october-fixture.example/receipt.zip";
  const steps = ["Read and verify the complete historical assessment catalog", "Preserve the assessment audit receipt"].map((name) => ({ name, ...success }));
  const responses = [
    [`${actions}/workflows/reviewed-historical-points.yml`, { id: 9, path: workflow }],
    [attempt, { id: 41, run_attempt: 2, workflow_id: 9, head_branch: "main", head_sha: sourceCommit, path: workflow, event: "workflow_dispatch", ...success, repository: identity, head_repository: identity }],
    [`${attempt}/jobs`, { total_count: 1, jobs: [{ name: "publish", ...success, steps }] }],
    [artifact, { id: 77, name: "historical-assessment-replay-2", expired: false, size_in_bytes: archive.length, digest: `sha256:${sha256Of(archive)}`, workflow_run: {
      id: 41, repository_id: repositoryId, head_repository_id: repositoryId, head_branch: "main", head_sha: sourceCommit,
    } }],
  ] as const;
  for (const [path, answer] of responses) routes.set(path, () => jsonResponse(answer));
  routes.set(`${artifact}/zip`, () => new Response(null, { status: 302, headers: { location: `https://${download}` } }));
  routes.set(download, () => new Response(archive));
  return routes;
}
