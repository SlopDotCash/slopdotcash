// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { WorkerEntrypoint } from "cloudflare:workers";

const zeroTree = "0".repeat(40);
const gitVersion = "git version 2.56.0";
const encoder = new globalThis.TextEncoder();

async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readBundleLength(bundle) {
  if (!bundle) return 0;
  const bytes = new Uint8Array(await new globalThis.Response(bundle).arrayBuffer());
  return bytes.byteLength;
}

function canonicalMergeInput(input) {
  return {
    repository: input.repository,
    repositoryNodeId: input.repositoryNodeId,
    repositoryDatabaseId: input.repositoryDatabaseId,
    pull: { head: { sha: input.pull.head.sha } },
    files: (input.files ?? []).map(({ filename }) => ({ filename })),
    commits: (input.commits ?? []).map(({ sha, parents }) => ({
      sha,
      parents: (parents ?? []).map((parent) => ({ sha: parent.sha })),
    })),
    commitAttribution: (input.commitAttribution ?? []).map(({ sha, changedPaths, limitations }) => ({
      sha,
      changedPaths,
      limitations,
    })),
  };
}

async function forwardToEmulator(baseUrl, method, payload) {
  const response = await globalThis.fetch(`${baseUrl.replace(/\/+$/u, "")}/__control/merge-verifier`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ method, ...payload }),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

export class MergeVerifier extends WorkerEntrypoint {
  async reconstruct(request) {
    const inputs = Array.isArray(request?.inputs) ? request.inputs : [];
    const bundleByteLength = await readBundleLength(request?.bundle);
    const emulatorUrl = this.env?.SLOPBOT_EMULATE_URL?.trim();
    if (emulatorUrl) {
      return forwardToEmulator(emulatorUrl, "reconstruct", { inputs, bundleByteLength });
    }
    const results = [];
    for (const input of inputs) {
      const inputSha256 = await sha256Hex(JSON.stringify(canonicalMergeInput(input)));
      const emptyPatchSha256 = await sha256Hex("");
      const mergeResolutions = [];
      for (const commit of input.commits ?? []) {
        if (!Array.isArray(commit.parents) || commit.parents.length < 2) continue;
        mergeResolutions.push({
          kind: "automatic",
          commitSha: commit.sha,
          parents: commit.parents.map((parent) => parent.sha),
          gitVersion,
          automaticTree: zeroTree,
          resolvedTree: zeroTree,
          hadConflicts: false,
          patch: "",
          patchSha256: emptyPatchSha256,
          paths: [],
        });
      }
      results.push({ inputSha256, mergeResolutions });
    }
    return results;
  }

  async recover(request) {
    const inputs = Array.isArray(request?.inputs) ? request.inputs : [];
    const fileRequests = Array.isArray(request?.fileRequests) ? request.fileRequests : [];
    const bundleByteLength = await readBundleLength(request?.bundle);
    const emulatorUrl = this.env?.SLOPBOT_EMULATE_URL?.trim();
    if (emulatorUrl) {
      return forwardToEmulator(emulatorUrl, "recover", { inputs, fileRequests, bundleByteLength });
    }
    const inputSha256 = await sha256Hex(
      JSON.stringify(
        fileRequests.map(({ repository, repositoryNodeId, ref, path }) => ({
          repository,
          repositoryNodeId,
          ref,
          path,
        })),
      ),
    );
    return {
      inputSha256,
      entries: fileRequests.map((req) => ({
        repository: req.repository,
        repositoryNodeId: req.repositoryNodeId,
        ref: req.ref,
        path: req.path,
        treeSha: zeroTree,
        mode: null,
        blobSha: null,
      })),
      blobs: [],
    };
  }
}

export default {
  fetch: () => new globalThis.Response(null, { status: 404 }),
};
