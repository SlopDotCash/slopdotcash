// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"; spec/slopbot/spendAlerts.md, "One claim per run, in order, and an ambiguous send is never resent"
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { Response as WorkerResponse } from "miniflare";
import type { ExtraWorker, Handler } from "../../testing.ts";
import { changes } from "../github/diff.ts";
import { type Commit, type GitHubWorld, blobSha, findMergeBase, treeSha } from "../github/world.ts";

const MERGE_GIT_VERSION = "git version 2.56.0";
const zeroTree = "0".repeat(40);
const encoder = new TextEncoder();

interface LocalMergeInput {
  readonly repository: string;
  readonly repositoryNodeId: string;
  readonly repositoryDatabaseId: number;
  readonly pull: { readonly head: { readonly sha: string } };
  readonly files: ReadonlyArray<{ readonly filename: string }>;
  readonly commits: ReadonlyArray<{ readonly sha: string; readonly parents: ReadonlyArray<{ readonly sha: string }> }>;
  readonly commitAttribution: ReadonlyArray<{
    readonly sha: string;
    readonly changedPaths: ReadonlyArray<string> | null;
    readonly limitations: ReadonlyArray<string>;
  }>;
}

interface LocalFileRequest {
  readonly repository: string;
  readonly repositoryNodeId: string;
  readonly ref: string;
  readonly path: string;
}

export interface MergeVerifierCallRecord {
  readonly kind: "reconstruct" | "recover";
  readonly repositories: ReadonlyArray<string>;
  readonly inputCount: number;
  readonly fileRequestCount: number;
  readonly bundleByteLength: number;
}

export interface LocalMergeVerifier {
  readonly workerName: string;
  readonly entrypoint: "MergeVerifier";
  readonly worker: ExtraWorker;
  readonly serviceBinding: { readonly worker: string; readonly entrypoint: "MergeVerifier" };
  readonly calls: ReadonlyArray<MergeVerifierCallRecord>;
  /** @throws {never} */
  reset(): void;
}

export interface RecordedNotifyEvent {
  readonly path: string;
  readonly body: unknown;
  readonly receivedAt: string;
}

export interface LocalNotifyRecorder {
  readonly handler: Handler;
  readonly notices: ReadonlyArray<RecordedNotifyEvent>;
  /** @throws {never} */
  reset(): void;
}

function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalMergeInput(input: LocalMergeInput): LocalMergeInput {
  return {
    repository: input.repository,
    repositoryNodeId: input.repositoryNodeId,
    repositoryDatabaseId: input.repositoryDatabaseId,
    pull: { head: { sha: input.pull.head.sha } },
    files: input.files.map(({ filename }) => ({ filename })),
    commits: input.commits.map(({ sha, parents }) => ({ sha, parents: parents.map((parent) => ({ sha: parent.sha })) })),
    commitAttribution: input.commitAttribution.map(({ sha, changedPaths, limitations }) => ({ sha, changedPaths, limitations })),
  };
}

function mergeInputSha256(input: LocalMergeInput): string {
  return sha256Hex(JSON.stringify(canonicalMergeInput(input)));
}

function fileRequestsSha256(requests: ReadonlyArray<LocalFileRequest>): string {
  return sha256Hex(
    JSON.stringify(requests.map(({ repository, repositoryNodeId, ref, path }) => ({ repository, repositoryNodeId, ref, path }))),
  );
}

interface TreeEntry {
  readonly mode: "100644" | "120000";
  readonly bytes: Uint8Array;
  readonly sha: string;
}

function entryOf(commit: Commit | undefined, path: string): TreeEntry | undefined {
  if (commit === undefined) return undefined;
  const symlink = commit.symlinks.get(path);
  if (symlink !== undefined) {
    const bytes = encoder.encode(symlink);
    return { mode: "120000", bytes, sha: blobSha(bytes) };
  }
  const file = commit.files.get(path);
  if (file !== undefined) {
    return { mode: "100644", bytes: file, sha: blobSha(file) };
  }
  return undefined;
}

function sameEntry(left: TreeEntry | undefined, right: TreeEntry | undefined): boolean {
  if (left === undefined && right === undefined) return true;
  if (left === undefined || right === undefined) return false;
  return left.mode === right.mode && left.sha === right.sha;
}

function combinedBytes(files: ReadonlyMap<string, Uint8Array>, symlinks: ReadonlyMap<string, string>): Map<string, Uint8Array> {
  const combined = new Map<string, Uint8Array>(files);
  for (const [path, target] of symlinks) combined.set(path, encoder.encode(target));
  return combined;
}

function threeWayMerge(base: Commit | undefined, parent0: Commit | undefined, parent1: Commit | undefined) {
  const allPaths = new Set<string>([
    ...(base?.files.keys() ?? []),
    ...(base?.symlinks.keys() ?? []),
    ...(parent0?.files.keys() ?? []),
    ...(parent0?.symlinks.keys() ?? []),
    ...(parent1?.files.keys() ?? []),
    ...(parent1?.symlinks.keys() ?? []),
  ]);
  const autoFiles = new Map<string, Uint8Array>();
  const autoSymlinks = new Map<string, string>();
  const conflictPaths = new Set<string>();
  const decoder = new TextDecoder();
  const store = (path: string, entry: TreeEntry | undefined) => {
    if (entry === undefined) return;
    if (entry.mode === "120000") autoSymlinks.set(path, decoder.decode(entry.bytes));
    else autoFiles.set(path, entry.bytes);
  };
  for (const path of [...allPaths].sort()) {
    const baseEntry = entryOf(base, path);
    const p0 = entryOf(parent0, path);
    const p1 = entryOf(parent1, path);
    if (sameEntry(p0, p1)) {
      store(path, p0);
    } else if (sameEntry(p0, baseEntry)) {
      store(path, p1);
    } else if (sameEntry(p1, baseEntry)) {
      store(path, p0);
    } else {
      conflictPaths.add(path);
      store(path, p1 ?? p0);
    }
  }
  return { autoFiles, autoSymlinks, conflictPaths };
}

function reconstructOne(world: GitHubWorld, input: LocalMergeInput) {
  const repo = world.findRepo(input.repository);
  const resolutions = [];
  for (const commitRef of input.commits) {
    if (commitRef.parents.length < 2) continue;
    const parents = commitRef.parents.map((parent) => parent.sha);
    const commit = repo?.commits.get(commitRef.sha);
    const resolvedTree = commit?.tree ?? zeroTree;
    const parent0Sha = parents[0] ?? "";
    const parent1Sha = parents[1] ?? "";
    const parent0 = repo?.commits.get(parent0Sha);
    const parent1 = repo?.commits.get(parent1Sha);
    const mergeBase = repo === undefined ? undefined : findMergeBase(repo.commits, parent0Sha, parent1Sha);
    const { autoFiles, autoSymlinks, conflictPaths } = threeWayMerge(mergeBase, parent0, parent1);
    const actualFiles = commit?.files ?? autoFiles;
    const actualSymlinks = commit?.symlinks ?? autoSymlinks;
    const autoCombined = combinedBytes(autoFiles, autoSymlinks);
    const actualCombined = combinedBytes(actualFiles, actualSymlinks);
    const diffEntries = changes(autoCombined, actualCombined);
    const modeChangedPaths = [...new Set([...autoSymlinks.keys(), ...actualSymlinks.keys()])]
      .filter((path) => autoSymlinks.has(path) !== actualSymlinks.has(path));
    const paths = [...new Set([...diffEntries.map((entry) => entry.filename), ...modeChangedPaths])].sort();
    const patch = diffEntries
      .map((entry) => (entry.patch === undefined ? "" : `--- a/${entry.filename}\n+++ b/${entry.filename}\n${entry.patch}`))
      .filter((chunk) => chunk !== "")
      .join("\n");
    const automaticTree = paths.length === 0 && conflictPaths.size === 0 ? resolvedTree : treeSha(autoFiles, autoSymlinks);
    resolutions.push({
      kind: "automatic" as const,
      commitSha: commitRef.sha,
      parents,
      gitVersion: MERGE_GIT_VERSION,
      automaticTree,
      resolvedTree,
      hadConflicts: conflictPaths.size > 0 || paths.length > 0,
      patch,
      patchSha256: sha256Hex(patch),
      paths,
    });
  }
  return {
    inputSha256: mergeInputSha256(input),
    mergeResolutions: resolutions,
  };
}

function recoverFiles(world: GitHubWorld, fileRequests: ReadonlyArray<LocalFileRequest>) {
  const blobs = new Map<string, { readonly sha: string; readonly sha256: string; readonly size: number; readonly gzipBase64: string }>();
  const entries = fileRequests.map((req) => {
    const repo = world.findRepo(req.repository);
    const commit = repo?.commits.get(req.ref);
    const symlinkTarget = commit?.symlinks.get(req.path);
    const bytes = symlinkTarget !== undefined ? encoder.encode(symlinkTarget) : commit?.files.get(req.path);
    const mode = symlinkTarget !== undefined ? ("120000" as const) : ("100644" as const);
    const treeShaValue = commit?.tree ?? zeroTree;
    if (bytes === undefined) {
      return {
        repository: req.repository,
        repositoryNodeId: req.repositoryNodeId,
        ref: req.ref,
        path: req.path,
        treeSha: treeShaValue,
        mode: null,
        blobSha: null,
      };
    }
    const sha = blobSha(bytes);
    if (!blobs.has(sha)) {
      blobs.set(sha, {
        sha,
        sha256: sha256Hex(bytes),
        size: bytes.length,
        gzipBase64: gzipSync(bytes).toString("base64"),
      });
    }
    return {
      repository: req.repository,
      repositoryNodeId: req.repositoryNodeId,
      ref: req.ref,
      path: req.path,
      treeSha: treeShaValue,
      mode,
      blobSha: sha,
    };
  });
  return {
    inputSha256: fileRequestsSha256(fileRequests),
    entries,
    blobs: [...blobs.values()],
  };
}

const mergeVerifierModule = `import { WorkerEntrypoint } from "cloudflare:workers";
async function readBundleLength(bundle) {
  if (!bundle) return 0;
  const bytes = new Uint8Array(await new Response(bundle).arrayBuffer());
  return bytes.byteLength;
}
export class MergeVerifier extends WorkerEntrypoint {
  async reconstruct(request) {
    const bundleByteLength = await readBundleLength(request?.bundle);
    const response = await this.env.HOST.fetch("http://merge-verifier.internal/reconstruct", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inputs: request?.inputs ?? [], bundleByteLength }),
    });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  }
  async recover(request) {
    const bundleByteLength = await readBundleLength(request?.bundle);
    const response = await this.env.HOST.fetch("http://merge-verifier.internal/recover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        inputs: request?.inputs ?? [],
        fileRequests: request?.fileRequests ?? [],
        bundleByteLength,
      }),
    });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  }
}
export default { fetch: () => new Response(null, { status: 404 }) };`;

/** @throws {never} */
export function createLocalMergeVerifier(world: () => GitHubWorld, workerName = "merge-verifier"): LocalMergeVerifier {
  const calls: MergeVerifierCallRecord[] = [];
  const hostHandler: Handler = async (request) => {
    const pathname = new URL(request.url).pathname;
    if (request.method !== "POST") return new WorkerResponse("Merge reconstruction unavailable: request", { status: 405 });
    const parsed = (await request.json().catch(() => undefined)) as {
      readonly inputs?: ReadonlyArray<LocalMergeInput>;
      readonly fileRequests?: ReadonlyArray<LocalFileRequest>;
      readonly bundleByteLength?: number;
    } | undefined;
    if (parsed === undefined || !Array.isArray(parsed.inputs)) {
      return new WorkerResponse("Merge reconstruction unavailable: request", { status: 400 });
    }
    const inputs: ReadonlyArray<LocalMergeInput> = parsed.inputs;
    const activeWorld = world();
    if (pathname === "/reconstruct") {
      calls.push({
        kind: "reconstruct",
        repositories: [...new Set(inputs.map((entry) => entry.repository))],
        inputCount: inputs.length,
        fileRequestCount: 0,
        bundleByteLength: parsed.bundleByteLength ?? 0,
      });
      const results = inputs.map((input) => reconstructOne(activeWorld, input));
      return WorkerResponse.json(results);
    }
    if (pathname === "/recover") {
      const fileRequests = Array.isArray(parsed.fileRequests) ? parsed.fileRequests : [];
      calls.push({
        kind: "recover",
        repositories: [...new Set(inputs.map((entry) => entry.repository))],
        inputCount: inputs.length,
        fileRequestCount: fileRequests.length,
        bundleByteLength: parsed.bundleByteLength ?? 0,
      });
      return WorkerResponse.json(recoverFiles(activeWorld, fileRequests));
    }
    return new WorkerResponse("Merge reconstruction unavailable: request", { status: 404 });
  };
  return {
    workerName,
    entrypoint: "MergeVerifier",
    worker: {
      name: workerName,
      module: mergeVerifierModule,
      services: { HOST: hostHandler },
    },
    serviceBinding: { worker: workerName, entrypoint: "MergeVerifier" },
    calls,
    reset: () => {
      calls.length = 0;
    },
  };
}

const notifyPaths = new Set(["/v1/slopbot-spend", "/v1/slopbot-failure"]);

/** @throws {never} */
export function createLocalNotifyRecorder(): LocalNotifyRecorder {
  const notices: RecordedNotifyEvent[] = [];
  const handler: Handler = async (request) => {
    const pathname = new URL(request.url).pathname;
    if (request.method !== "POST" || !notifyPaths.has(pathname)) {
      return new WorkerResponse("not found", { status: 404 });
    }
    const text = await request.text();
    let body: unknown = null;
    if (text !== "") {
      try {
        body = JSON.parse(text);
      } catch {
        return new WorkerResponse("invalid json", { status: 400 });
      }
    }
    notices.push({ path: pathname, body, receivedAt: new Date().toISOString() });
    return new WorkerResponse(null, { status: 202 });
  };
  return {
    handler,
    notices,
    reset: () => {
      notices.length = 0;
    },
  };
}
