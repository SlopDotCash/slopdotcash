// spec/contributor/evidence.md, "Only one inspected, disclosed, consented snapshot of bounded size can be selected"; spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { createHash } from "node:crypto";
import type { Driver, Options } from "../../gen/contributor__evidence.conformance.ts";
import type { Event, EvidenceState, RunReply, SignedReceipt, Snapshot } from "../../gen/contributor__evidence.ts";
import type { LocalReceipt } from "../../gen/contributor__localReceipt.ts";
import { isExactClientIdentifier, isExactModelIdentifier, isExactProviderIdentifier } from "../../src/client/identity/model.schema.ts";
import { usageVerdict } from "../../src/client/receipts/policy.ts";
import { traceContentType, validSha256 } from "../../src/runs/validation.ts";

const maxTraceBytes = 8_388_608;
const signatureVerifier = -1;
const slopServer = -2;
const contributorClient = 1;

const noReceipt: SignedReceipt = { signed: false, runDigest: "", traceDigest: "", deviceKey: "", provider: "", model: "", client: "" };
const initialState = (): EvidenceState => ({ phase: "Undecided", digest: "", size: 0, storedDigest: "", receipt: noReceipt });
const hex = (value: string) => createHash("sha256").update(value).digest("hex");

function validSnapshot(snapshot: Snapshot): boolean {
  const mime = snapshot.media === "NdjsonText" ? "application/x-ndjson" : "text/plain";
  const resolved = traceContentType(mime);
  return resolved !== undefined && snapshot.digest !== "" && validSha256(hex(snapshot.digest))
    && snapshot.size >= 1 && snapshot.size <= maxTraceBytes && snapshot.inspected && snapshot.disclosed && snapshot.consent;
}

function consistentRun(reply: RunReply): boolean {
  return reply.serverRun !== "" && reply.stage !== "NoServerRun"
    && ((reply.stage === "AwaitingTrace") === (reply.storedDigest === ""));
}

function consistentLocal(local: LocalReceipt): boolean {
  const declared = local.declared.provider !== "" && local.declared.model !== "" && local.declared.client !== "";
  const installed = local.installed.template !== "" && local.installed.revision > 0 && local.installed.digest !== "";
  const validCandidate = local.candidate.valid && local.candidate.digest !== "" && local.candidate.completionAt >= local.startedAt;
  const stateOk = (!local.started || local.startedAt > 0)
    && (!local.active || local.started)
    && (local.finish === "Idle" || local.active)
    && (!(local.started && !local.active) || local.completed.valid)
    && (!local.started || (declared && installed));
  const candidateOk = !(local.finish === "Validated" || local.finish === "Staged" || local.finish === "Published") || validCandidate;
  const completedOk = (!local.completed.valid || (local.started && local.completed.digest !== "" && local.completed.completionAt >= local.startedAt))
    && (local.finish !== "Published" || (local.completed.valid && local.completed.digest === local.candidate.digest));
  const optionalOk = local.consent || local.capture === "Unavailable";
  const successOk = local.result !== "Succeeded" || (local.completed.valid && !local.active);
  return stateOk && candidateOk && completedOk && optionalOk && successOk;
}

function receiptComplete(receipt: SignedReceipt): boolean {
  return receipt.signed && receipt.runDigest !== "" && receipt.deviceKey !== ""
    && isExactProviderIdentifier(receipt.provider) && isExactModelIdentifier(receipt.model) && isExactClientIdentifier(receipt.client);
}

const states = new Map<string, EvidenceState>();
const stateOf = (key: string): EvidenceState => {
  const found = states.get(key);
  if (found !== undefined) return found;
  const made = initialState();
  states.set(key, made);
  return made;
};

export const driver: Driver = {
  reset: () => states.clear(),
  dispatch: (key, event: Event, by) => {
    const sender = Number(by);
    const current = stateOf(key);
    switch (event.type) {
      case "decline": {
        if (sender !== contributorClient || (current.phase !== "Undecided" && current.phase !== "Selected" && current.phase !== "UploadFailed")) return "refused";
        states.set(key, { ...current, phase: "Declined" });
        return "accepted";
      }
      case "declareHumanOnly": {
        if (sender !== contributorClient || current.phase !== "Undecided" || current.receipt.signed) return "refused";
        states.set(key, { ...current, phase: "HumanOnly" });
        return "accepted";
      }
      case "selectTrace": {
        if (sender !== contributorClient || !validSnapshot(event.snapshot)) return "refused";
        if (current.phase !== "Undecided" && current.phase !== "Declined" && current.phase !== "UploadFailed" && current.phase !== "Stored") return "refused";
        states.set(key, { ...current, phase: "Selected", digest: event.snapshot.digest, size: event.snapshot.size });
        return "accepted";
      }
      case "register": {
        if (sender !== slopServer || current.phase !== "Selected" || !consistentRun(event.runReply)) return "refused";
        if (current.storedDigest !== "" && event.runReply.storedDigest !== current.storedDigest) return "refused";
        states.set(key, { ...current, storedDigest: current.storedDigest === "" ? event.runReply.storedDigest : current.storedDigest });
        return "accepted";
      }
      case "store": {
        if (sender !== slopServer || current.phase !== "Selected" || current.storedDigest !== "") return "refused";
        if (event.uploadReply.serverRun === "" || event.uploadReply.digest !== current.digest || event.uploadReply.stage !== "TraceUploaded") return "refused";
        states.set(key, { ...current, phase: "Stored", storedDigest: event.uploadReply.digest });
        return "accepted";
      }
      case "reuse": {
        if (sender !== contributorClient || current.phase !== "Selected" || current.storedDigest === "" || current.storedDigest !== current.digest) return "refused";
        states.set(key, { ...current, phase: "Stored" });
        return "accepted";
      }
      case "refuseDifferentSelection": {
        if (sender !== contributorClient || current.phase !== "Selected" || current.storedDigest === "" || current.storedDigest === current.digest) return "refused";
        states.set(key, { ...current, phase: "UploadFailed" });
        return "accepted";
      }
      case "stopAttempt": {
        if (sender !== contributorClient || (current.phase !== "Selected" && current.phase !== "Stored")) return "refused";
        const nextPhase = current.storedDigest !== "" && current.storedDigest === current.digest ? "Stored" : "UploadFailed";
        states.set(key, { ...current, phase: nextPhase });
        return "accepted";
      }
      case "signReceipt": {
        const matchesRun = consistentLocal(event.local)
          && event.local.completed.valid
          && event.receipt.runDigest === event.local.completed.digest
          && event.receipt.provider === event.local.declared.provider
          && event.receipt.model === event.local.declared.model
          && event.receipt.client === event.local.declared.client;
        const traceBinds = event.receipt.traceDigest === "" || (current.phase === "Stored" && event.receipt.traceDigest === current.storedDigest);
        if (sender !== signatureVerifier || current.receipt.signed || current.phase === "HumanOnly" || !receiptComplete(event.receipt) || !matchesRun || !traceBinds) {
          return "refused";
        }
        const usage = usageVerdict({ measured: false, available: false, inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 0, costIsZero: true, sessionCount: 0 });
        if (usage !== "Consistent") throw new Error(`unexpected usage verdict: ${usage}`);
        states.set(key, { ...current, receipt: event.receipt });
        return "accepted";
      }
    }
  },
  observe: (key) => stateOf(key),
};

export const options: Options = { keys: ["evidence"] };
