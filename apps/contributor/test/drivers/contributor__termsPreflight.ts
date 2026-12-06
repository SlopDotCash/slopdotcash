// spec/contributor/termsPreflight.md, "Start without the option writes a version 1 record; with it, a version 2 record after the preflight"; spec/contributor/termsPreflight.md, "Each named document is digest-verified on an allowlisted host, and the cache never grants authority"
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Driver, Options } from "../../gen/contributor__termsPreflight.conformance.ts";
import type { Binding, Document, Event, Fetch, Host, Terms, TermsPreflight } from "../../gen/contributor__termsPreflight.ts";
import type { ProjectView } from "../../gen/frontend__projections.ts";
import { removeRoot, scriptRoot } from "../support/scripts/fixture.ts";

interface TermsPreflightScript {
  preflight(projectId: string, options?: { readonly testAuthority?: string }): Promise<{ readonly policyRevision: string }>;
}

const sandbox = scriptRoot("terms-preflight-driver", "example/project", ["terms-preflight.mjs"]);
const preflightModule = (await import(pathToFileURL(join(sandbox.scripts, "terms-preflight.mjs")).href)) as TermsPreflightScript;
const fixtureDir = mkdtempSync(join(tmpdir(), "slop-terms-preflight-driver-"));

const maxRefusals = 9_007_199_254_740_000;
const noBinding: Binding = { authorityVerified: false, proofRevision: 0, activatedAt: 0, proofVerifiedAt: 0 };
const initialState = (): TermsPreflight => ({
  phase: "Idle",
  pending: 0,
  revision: 0,
  binding: noBinding,
  recordVersion: 0,
  acknowledgedRevision: 0,
  refusals: 0,
  fromCache: 0,
  fromNetwork: 0,
  cacheRejected: false,
  cacheCloseFailed: false,
  cachePublishFailed: false,
  documentsRequired: false,
  projectActive: false,
  researching: false,
  accepted: [],
});

const fetched = (f: Fetch) => f.ok && !f.redirected && f.withinLimit;
const allowedHost = (h: Host) => h === "GitHub" || h === "RawGitHub" || h === "ProximityPrize";
const cacheable = (d: Document) => d.host === "RawGitHub" && d.immutableUrl;
const usesCache = (d: Document) => cacheable(d) && d.cachedMatches;
const documentVerified = (d: Document) => allowedHost(d.host) && (usesCache(d) || (fetched(d.fetch) && d.digestMatches));
const collected = (view: ProjectView) => view.registered && !view.retired && !view.legacy && !view.paused && !view.flagged && !view.quarantined;

let probeCounter = 0;

async function checkTermsViaScript(terms: Terms): Promise<boolean> {
  if (!fetched(terms.fetch) || terms.termsRevision <= 0 || terms.documents < 0 || terms.documents > 3) return false;
  const projectId = `widget-${++probeCounter}`;
  const dir = join(fixtureDir, "projects", projectId);
  mkdirSync(dir, { recursive: true });
  const rev = `rev-${terms.termsRevision}`;
  const proofRev = `rev-${terms.proofRevision}`;
  const verifiedAt = new Date(terms.proofVerifiedAt * 1000).toISOString();
  const activatedAt = new Date(terms.activatedAt * 1000).toISOString();
  const payload = {
    schemaVersion: "1",
    projectId: terms.exactIdentity ? projectId : "other-project",
    status: "active",
    steward: "owner",
    authority: terms.authorityVerified
      ? { state: "verified", proof: { policyRevision: proofRev, verifiedAt } }
      : { state: "unverified", proof: null },
    terms: {
      revision: rev,
      receiptPolicy: terms.receiptActive
        ? { state: "active", activatedAt, bindings: [] }
        : { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      repositoryLicense: { state: "unverified", url: null, fileSha256: null },
      inbound: { termsUrl: null, fileSha256: null },
      externalPrize: null,
    },
  };
  writeFileSync(join(dir, "terms.json"), JSON.stringify(payload));
  try {
    const result = await preflightModule.preflight(projectId, { testAuthority: pathToFileURL(fixtureDir).href });
    return result.policyRevision === rev;
  } catch {
    return false;
  }
}

async function checkDocumentDigestViaScript(d: Document): Promise<boolean> {
  if (!allowedHost(d.host)) return false;
  if (usesCache(d)) return true;
  if (!fetched(d.fetch)) return false;
  const projectId = `doc-${++probeCounter}`;
  const dir = join(fixtureDir, "projects", projectId);
  mkdirSync(dir, { recursive: true });
  const body = `license-text-${probeCounter}\n`;
  const docPath = join(dir, "LICENSE");
  writeFileSync(docPath, body);
  const actualSha = createHash("sha256").update(body).digest("hex");
  const expectedSha = d.digestMatches ? actualSha : "0".repeat(64);
  writeFileSync(join(dir, "terms.json"), JSON.stringify({
    schemaVersion: "1",
    projectId,
    status: "active",
    steward: "owner",
    authority: { state: "unverified", proof: null },
    terms: {
      revision: "rev-1",
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      repositoryLicense: { state: "verified", url: pathToFileURL(docPath).href, fileSha256: expectedSha },
      inbound: { termsUrl: null, fileSha256: null },
      externalPrize: null,
    },
  }));
  try {
    await preflightModule.preflight(projectId, { testAuthority: pathToFileURL(fixtureDir).href });
    return true;
  } catch {
    return false;
  }
}

const states = new Map<string, TermsPreflight>();
const stateOf = (key: string): TermsPreflight => {
  const found = states.get(key);
  if (found !== undefined) return found;
  const made = initialState();
  states.set(key, made);
  return made;
};

export const driver: Driver & AsyncDisposable = {
  reset: () => states.clear(),
  dispatch: async (key, event: Event) => {
    const p = stateOf(key);
    switch (event.type) {
      case "startPlain": {
        if (p.phase !== "Idle" && p.phase !== "Refused") return "refused";
        states.set(key, { ...p, phase: "Started", recordVersion: 1, acknowledgedRevision: 0 });
        return "accepted";
      }
      case "startVerified": {
        if ((p.phase !== "Idle" && p.phase !== "Refused") || p.refusals >= maxRefusals) return "refused";
        states.set(key, {
          ...p,
          phase: "ReadingTerms",
          pending: 0,
          revision: 0,
          binding: noBinding,
          accepted: [],
          fromCache: 0,
          fromNetwork: 0,
          cacheRejected: false,
          cacheCloseFailed: false,
          cachePublishFailed: false,
        });
        return "accepted";
      }
      case "readTerms": {
        if (p.phase !== "ReadingTerms") return "refused";
        const ok = await checkTermsViaScript(event.terms);
        states.set(key, ok
          ? {
            ...p,
            phase: "VerifyingDocuments",
            pending: event.terms.documents,
            revision: event.terms.termsRevision,
            binding: {
              authorityVerified: event.terms.authorityVerified,
              proofRevision: event.terms.proofRevision,
              activatedAt: event.terms.activatedAt,
              proofVerifiedAt: event.terms.proofVerifiedAt,
            },
            documentsRequired: event.terms.documents > 0,
          }
          : { ...p, phase: "Refused", pending: 0, refusals: p.refusals + 1 });
        return "accepted";
      }
      case "verifyDocument": {
        if (p.phase !== "VerifyingDocuments" || p.pending <= 0) return "refused";
        const verified = await checkDocumentDigestViaScript(event.d);
        if (verified !== documentVerified(event.d)) {
          throw new Error("terms-preflight.mjs disagreed with document verification rule");
        }
        if (!verified) {
          states.set(key, { ...p, phase: "Refused", pending: 0, refusals: p.refusals + 1 });
        } else if (usesCache(event.d)) {
          states.set(key, {
            ...p,
            pending: p.pending - 1,
            fromCache: p.fromCache + 1,
            accepted: [...p.accepted, { document: event.d, cached: true }],
            cacheCloseFailed: p.cacheCloseFailed || event.d.closeFails,
          });
        } else {
          states.set(key, {
            ...p,
            pending: p.pending - 1,
            fromNetwork: p.fromNetwork + 1,
            accepted: [...p.accepted, { document: event.d, cached: false }],
            cacheRejected: p.cacheRejected || cacheable(event.d),
            cacheCloseFailed: p.cacheCloseFailed || (cacheable(event.d) && event.d.closeFails),
            cachePublishFailed: p.cachePublishFailed || (cacheable(event.d) && event.d.publishFails),
          });
        }
        return "accepted";
      }
      case "acknowledge": {
        if (p.phase !== "VerifyingDocuments" || p.pending !== 0) return "refused";
        states.set(key, { ...p, phase: "Started", recordVersion: 2, acknowledgedRevision: p.revision });
        return "accepted";
      }
      case "observeProject": {
        const active = collected(event.view);
        states.set(key, { ...p, projectActive: active, researching: p.researching && active });
        return "accepted";
      }
      case "beginResearch": {
        if (p.recordVersion !== 2 || !p.projectActive || p.researching) return "refused";
        states.set(key, { ...p, researching: true });
        return "accepted";
      }
    }
  },
  observe: (key) => stateOf(key),
  [Symbol.asyncDispose]: () => {
    removeRoot(sandbox.root);
    rmSync(fixtureDir, { recursive: true, force: true });
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["preflight"], walks: 20, steps: 14 };
