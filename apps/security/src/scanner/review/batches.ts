// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"; spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"
import { sha256Of } from "@repo/platform/git/bytes";
import { DETERMINISTIC_COVERAGE_ID, INVENTORY_SCHEMA, MAX_INVENTORY_BYTES, MAX_INVENTORY_ITEMS, textParts } from "../inspect/inspection.ts";
import { type InventoryItem, MATCH_PREFIX, type RepositoryInspection } from "../inspect/model.ts";
import { surfacesOf } from "../inspect/surfaces.ts";
import { type ReviewPass, SCAN_REVIEW_AREAS, type ScanArea, type ScannerEvidence, type VerifiedCoverage } from "../providers/review.ts";
import { type CoverageScope, referencedPath, worstCoverage } from "./coverage.ts";
import { fittedAliasCount, prefixSums, spanStarts, worstRank } from "./plan.ts";

export const DEFAULT_BATCH_TOKENS = 150_000;
export const BYTES_PER_TOKEN = 3;
export const MAX_CALL_ATTEMPTS = 3;
const ITEM_OVERHEAD_BYTES = 160;
const BATCH_OVERHEAD_BYTES = 2_048;
const MAX_BUNDLE_GAPS = 100;
const MAX_CALL_MATCHES = 25;
const partSuffix = /(?:#(?:part-\d+-of-\d+|signals))+$/u;

export interface PlannedCall {
  readonly evidence: string;
  readonly inputSha256: string;
  readonly items: number;
  readonly estimatedTokens: number;
}

export type SameBytesOutsideBatches = ReadonlyArray<{ readonly sourcePath: string; readonly sourceSha256: string; readonly batch: string; readonly paths: ReadonlyArray<string> }>;

export type ReviewPlan =
  | { readonly mode: "single"; readonly call: PlannedCall }
  | { readonly mode: "batched"; readonly batches: ReadonlyArray<PlannedCall>; readonly batchTokens: number; readonly sameBytesOutsideBatches: SameBytesOutsideBatches };

interface Inventory {
  readonly items: ReadonlyArray<InventoryItem>;
  readonly visibilityGaps: ReadonlyArray<string>;
}

const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).byteLength;
const itemBytes = (item: InventoryItem) => byteLength(JSON.stringify(item)) + ITEM_OVERHEAD_BYTES;
const tokens = (bytes: number) => Math.ceil(bytes / BYTES_PER_TOKEN);

/** @throws {never} */
export function callTimeoutMs(estimatedTokens: number): number {
  return Math.min(600_000, 120_000 + estimatedTokens);
}

function planned(evidence: string, items: number): PlannedCall {
  return { evidence, inputSha256: sha256Of(evidence), items, estimatedTokens: tokens(byteLength(evidence)) };
}

/** @throws {never} */
export function callPaths(call: PlannedCall): ReadonlySet<string> {
  const bundle = JSON.parse(call.evidence) as { readonly items: ReadonlyArray<{ readonly id: string }>; readonly sameBytesAs?: Readonly<Record<string, ReadonlyArray<string>>> };
  return new Set([...bundle.items.map((item) => referencedPath(item.id)), ...Object.values(bundle.sameBytesAs ?? {}).flat().map(referencedPath)]);
}

/** @throws {never} */
export function coveredPaths(inspection: RepositoryInspection): ReadonlySet<string> {
  return new Set([...inspection.deterministic.map((record) => record.path), ...inspection.media.map((record) => record.path), ...inspection.artifacts.map((artifact) => artifact.path)]);
}

/** @throws {never} */
export function batchScopes(inspection: RepositoryInspection, batches: ReadonlyArray<PlannedCall>, sameBytesOutsideBatches: SameBytesOutsideBatches): { readonly batch: (index: number) => CoverageScope; readonly synthesis: CoverageScope } {
  const covered = coveredPaths(inspection);
  const batchPaths = batches.map(callPaths);
  const outside = sameBytesOutsideBatches.flatMap((entry) => entry.paths.map(referencedPath));
  return {
    batch: (index) => ({
      kind: "batch",
      supplied: batchPaths[index] ?? new Set(),
      elsewhere: new Set([...batchPaths.flatMap((paths, other) => (other === index ? [] : [...paths])), ...outside]),
      covered,
    }),
    synthesis: {
      kind: "synthesis",
      supplied: new Set(["prepass", ...batches.map((_, index) => `batch-${index + 1}`)]),
      elsewhere: new Set([...batchPaths.flatMap((paths) => [...paths]), ...outside]),
      covered,
    },
  };
}

function inventoryOf(inspection: RepositoryInspection): Inventory {
  return JSON.parse(new TextDecoder().decode(inspection.inventory)) as Inventory;
}

function batchParts(item: InventoryItem, limit: number): InventoryItem[] {
  const framing = BATCH_OVERHEAD_BYTES + itemBytes({ id: `${item.id}#part-999999-of-999999`, text: "", sha256: item.sha256 });
  return textParts(item.text, Math.floor((limit - framing) / 6)).map((text, index, parts) => ({ id: `${item.id}#part-${index + 1}-of-${parts.length}`, text, sha256: sha256Of(text) }));
}

function tier(id: string, risky: ReadonlySet<string>): number {
  const path = id.replace(partSuffix, "");
  if (path === DETERMINISTIC_COVERAGE_ID || id.startsWith("/slop-scan/symlink/") || id.startsWith(MATCH_PREFIX) || id.startsWith("execution:") || id.startsWith("slop-skill-template/")) return 0;
  const lower = path.toLowerCase();
  const surfaces = surfacesOf(path);
  if (risky.has(path) || surfaces.includes("installScripts") || surfaces.includes("agentInstructions") || surfaces.includes("manifests") || lower.startsWith(".github/") || /(?:^|\/)(?:dockerfile|containerfile|docker-compose[^/]*\.ya?ml)$/u.test(lower)) return 0;
  if (/(?:^|\/)(?:tests?|__tests__|spec|fixtures?|examples?|docs?)\//u.test(lower) || /\.(?:test|spec)\.[^/]+$/u.test(lower) || surfaces.includes("dependencies")) return 2;
  return 1;
}

/** @throws {Error} */
export function planReview(inspection: RepositoryInspection, batchTokens = DEFAULT_BATCH_TOKENS): ReviewPlan {
  if (!Number.isSafeInteger(batchTokens) || batchTokens < 100_000) throw new Error("A batch needs at least 100,000 tokens");
  const evidence = new TextDecoder().decode(inspection.inventory);
  const inventory = inventoryOf(inspection);
  const fits = inspection.inventory.byteLength <= MAX_INVENTORY_BYTES && inventory.items.length <= MAX_INVENTORY_ITEMS && inventory.items.filter((item) => item.id.startsWith(MATCH_PREFIX)).length <= MAX_CALL_MATCHES && inventory.visibilityGaps.length <= MAX_BUNDLE_GAPS && inventory.visibilityGaps.every((gap) => gap.length <= 1000);
  if (fits) return { mode: "single", call: planned(evidence, inventory.items.length) };
  const batchEvidence = (index: number, count: number, items: ReadonlyArray<InventoryItem>, aliases: Readonly<Record<string, ReadonlyArray<string>>>) =>
    JSON.stringify({
      schemaVersion: INVENTORY_SCHEMA,
      batch: { index, count, inventorySha256: inspection.inventorySha256, note: "One batch of a repository review; coverage refers to the supplied items. A repository-level synthesis follows." },
      items,
      ...(Object.keys(aliases).length > 0 ? { sameBytesAs: aliases } : {}),
      artifacts: [],
      visibilityGaps: [],
    });
  const risky = new Set(inspection.riskSignals);
  const limit = Math.min(batchTokens * BYTES_PER_TOKEN, MAX_INVENTORY_BYTES);
  const widest = Number.MAX_SAFE_INTEGER;
  const items = inventory.items.flatMap((item) => (byteLength(batchEvidence(widest, widest, [item], {})) > limit ? batchParts(item, limit) : [item]));
  const first = new Map<string, InventoryItem>();
  const sameBytes = new Map<string, string[]>();
  for (const item of items) {
    const original = first.get(item.sha256);
    if (original === undefined) first.set(item.sha256, item);
    else sameBytes.set(original.id, [...(sameBytes.get(original.id) ?? []), item.id]);
  }
  const ordered = items
    .filter((item) => first.get(item.sha256) === item)
    .map((item, position) => ({ item, position, tier: (sameBytes.get(item.id) ?? []).reduce((lowest, id) => Math.min(lowest, tier(id, risky)), tier(item.id, risky)) }))
    .sort((a, b) => a.tier - b.tier || a.position - b.position)
    .map((entry) => entry.item);
  const prepared = ordered.map((item) => {
    const aliases = sameBytes.get(item.id) ?? [];
    const base = byteLength(batchEvidence(widest, widest, [item], { [item.id]: [] }));
    const fitted = aliases.slice(0, fittedAliasCount(base, prefixSums(aliases.map((alias) => byteLength(JSON.stringify(alias)))), limit));
    const aliasBytes = fitted.length === 0 ? 0 : byteLength(JSON.stringify({ [item.id]: fitted }));
    return { item, aliases: fitted, rest: aliases.slice(fitted.length), bytes: Math.max(itemBytes(item) + aliasBytes, item.id.startsWith(MATCH_PREFIX) ? Math.ceil((limit - BATCH_OVERHEAD_BYTES) / (MAX_CALL_MATCHES + 1)) + 1 : 0) };
  });
  const starts = spanStarts(prefixSums(prepared.map((entry) => entry.bytes)), prepared.map((entry) => entry.rest.length > 0), BATCH_OVERHEAD_BYTES, limit, MAX_INVENTORY_ITEMS);
  const groups: (typeof prepared)[] = [];
  const groupOf: number[] = [];
  prepared.forEach((entry, position) => {
    if (starts[position] === position) groups.push([]);
    groups.at(-1)?.push(entry);
    groupOf.push(groups.length - 1);
  });
  const batches = groups.map((group, index) =>
    planned(batchEvidence(index + 1, groups.length, group.map((entry) => entry.item), Object.fromEntries(group.filter((entry) => entry.aliases.length > 0).map((entry) => [entry.item.id, entry.aliases]))), group.length),
  );
  const sameBytesOutsideBatches = prepared.flatMap((entry, position) => (entry.rest.length > 0 ? [{ sourcePath: entry.item.id, sourceSha256: entry.item.sha256, batch: `batch-${(groupOf[position] ?? 0) + 1}`, paths: entry.rest }] : []));
  return { mode: "batched", batches, batchTokens, sameBytesOutsideBatches };
}

/** @throws {Error} */
export function synthesisCall(inspection: RepositoryInspection, batches: ReadonlyArray<PlannedCall>, results: ReadonlyArray<ScannerEvidence>, batchTokens: number, sameBytesOutsideBatches: SameBytesOutsideBatches): PlannedCall {
  const inventory = inventoryOf(inspection);
  const batchInputs = batches.map((batch) => JSON.parse(batch.evidence) as Inventory & { readonly sameBytesAs?: Readonly<Record<string, ReadonlyArray<string>>> });
  const sameBytesInBatches = batchInputs.flatMap((batch, index) =>
    batch.items.flatMap((item) => {
      const paths = batch.sameBytesAs?.[item.id] ?? [];
      return paths.length === 0 ? [] : [{ sourcePath: item.id, sourceSha256: item.sha256, batch: `batch-${index + 1}`, paths }];
    }),
  );
  const risky = new Set(inspection.riskSignals);
  const summarizedAliases = (entries: SameBytesOutsideBatches) => {
    const flaggedAliases = entries.flatMap((entry) => {
      const paths = entry.paths.filter((path) => risky.has(path.replace(partSuffix, "")));
      return paths.length === 0 ? [] : [{ ...entry, paths }];
    });
    return { sources: entries.length, paths: entries.reduce((sum, entry) => sum + entry.paths.length, 0), ...(flaggedAliases.length > 0 ? { flaggedAliases } : {}) };
  };
  const listing = (full: boolean) => ({
    inventorySha256: inspection.inventorySha256,
    coverage: inspection.coverage,
    checks: inspection.checks,
    findings: inspection.findings,
    artifacts: inspection.artifacts.map((artifact) => ({ path: artifact.path, type: artifact.type, sha256: artifact.sha256 })),
    downloads: inspection.downloads,
    riskSignals: inspection.riskSignals,
    visibilityGaps: inspection.visibilityGaps,
    ...(inspection.notes.length > 0 ? { notes: inspection.notes } : {}),
    batches: batches.map((batch, index) => ({ id: `batch-${index + 1}`, items: full ? (batchInputs[index]?.items ?? []).map((item) => item.id) : batch.items })),
    ...(sameBytesInBatches.length > 0 ? { sameBytesAs: full ? sameBytesInBatches : { ...summarizedAliases(sameBytesInBatches), note: "Paths byte-identical to a reviewed item, supplied beside that item in the retained batch inventories" } } : {}),
    ...(sameBytesOutsideBatches.length > 0 ? { sameBytesOutsideBatches: full ? sameBytesOutsideBatches : { ...summarizedAliases(sameBytesOutsideBatches), note: "Paths byte-identical to a reviewed item, listed in the retained inventory" } } : {}),
    deterministicOnly: {
      count: inspection.deterministic.length,
      bytes: inspection.deterministic.reduce((sum, row) => sum + row.bytes, 0),
      files: full ? inspection.deterministic : `${inspection.deterministic.length} files listed in the retained inventory`,
    },
  });
  const whole = JSON.stringify(listing(true));
  const prepass = byteLength(whole) > (batchTokens * BYTES_PER_TOKEN) / 2 ? JSON.stringify(listing(false)) : whole;
  const gaps = inventory.visibilityGaps.map((gap) => gap.slice(0, 1000));
  const bundleGaps = gaps.length > MAX_BUNDLE_GAPS ? [...gaps.slice(0, MAX_BUNDLE_GAPS - 1), `${gaps.length - MAX_BUNDLE_GAPS + 1} further visibility gaps are listed in the prepass item`] : gaps;
  const bundleOf = (prepassText: string, batchTexts: ReadonlyArray<string>) => {
    const items = [{ id: "prepass", text: prepassText }, ...batchTexts.map((text, index) => ({ id: `batch-${index + 1}`, text }))].map((item) => ({ ...item, sha256: sha256Of(item.text) }));
    return planned(JSON.stringify({ schemaVersion: INVENTORY_SCHEMA, synthesis: { inventorySha256: inspection.inventorySha256 }, items, artifacts: [], visibilityGaps: bundleGaps }), items.length);
  };
  const full = bundleOf(
    prepass,
    results.map((result) => JSON.stringify({ verdict: result.review.verdict, confidence: result.confidence, coverage: result.coverage, findings: result.findings, matches: result.matches ?? [], gaps: result.coverageGaps ?? [] })),
  );
  if (byteLength(full.evidence) <= MAX_INVENTORY_BYTES) return full;
  const severityRank: Readonly<Record<string, number>> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
  const levels = [
    { summary: 1000, needs: 500, ids: 20, findings: 100, matches: 25, gaps: 100, list: 1000 },
    { summary: 500, needs: 250, ids: 10, findings: 50, matches: 10, gaps: 50, list: 500 },
    { summary: 250, needs: 100, ids: 5, findings: 25, matches: 5, gaps: 25, list: 200 },
    { summary: 120, needs: 0, ids: 3, findings: 10, matches: 0, gaps: 10, list: 50 },
    { summary: 60, needs: 0, ids: 1, findings: 3, matches: 0, gaps: 0, list: 10 },
  ];
  let summarized = full;
  for (const level of levels) {
    const base = listing(false);
    const cappedPrepass = JSON.stringify({
      ...base,
      findings: base.findings.slice(0, level.list),
      artifacts: base.artifacts.slice(0, level.list),
      downloads: base.downloads.slice(0, level.list),
      riskSignals: base.riskSignals.slice(0, level.list),
      visibilityGaps: base.visibilityGaps.slice(0, level.list),
      ...(base.notes === undefined ? {} : { notes: base.notes.slice(0, level.list) }),
      counts: { findings: base.findings.length, artifacts: base.artifacts.length, downloads: base.downloads.length, riskSignals: base.riskSignals.length, visibilityGaps: base.visibilityGaps.length, notes: base.notes?.length ?? 0 },
      note: "Prepass lists are truncated to fit the synthesis bundle; counts give the full totals and the retained inventory lists every entry",
    });
    summarized = bundleOf(
      cappedPrepass,
      results.map((result) => {
        const ranked = [...result.findings].sort((a, b) => (severityRank[b.severity] ?? 0) - (severityRank[a.severity] ?? 0));
        const kept = ranked.slice(0, level.findings);
        return JSON.stringify({
          verdict: result.review.verdict,
          confidence: result.confidence,
          coverage: result.coverage,
          findings: kept.map((finding) => ({
            severity: finding.severity,
            impact: finding.impact,
            summary: finding.summary.slice(0, level.summary),
            evidenceIds: finding.evidenceIds.slice(0, level.ids),
            ...(finding.needs !== undefined && level.needs > 0 ? { needs: finding.needs.slice(0, level.needs) } : {}),
          })),
          ...(ranked.length > kept.length ? { findingsOmitted: ranked.length - kept.length } : {}),
          matches: (result.matches ?? []).slice(0, level.matches),
          gaps: (result.coverageGaps ?? []).slice(0, level.gaps),
        });
      }),
    );
    if (byteLength(summarized.evidence) <= MAX_INVENTORY_BYTES) return summarized;
  }
  return summarized;
}

/** @throws {never} */
export function withEarlierAttempts(last: ScannerEvidence, earlier: ReadonlyArray<ScannerEvidence>): ScannerEvidence {
  if (earlier.length === 0) return last;
  const attempts = [...earlier, last];
  const failed = last.review.status === "failed";
  const counted = attempts.filter((attempt) => attempt.usage !== null);
  const priced = attempts.filter((attempt) => attempt.cost !== null);
  const usage = counted.reduce(
    (sum, attempt) => ({
      uncachedInput: sum.uncachedInput + (attempt.usage?.uncachedInput ?? 0),
      cachedInput: sum.cachedInput + (attempt.usage?.cachedInput ?? 0),
      cacheCreation: sum.cacheCreation + (attempt.usage?.cacheCreation ?? 0),
      output: sum.output + (attempt.usage?.output ?? 0),
    }),
    { uncachedInput: 0, cachedInput: 0, cacheCreation: 0, output: 0 },
  );
  const basis = priced.at(-1)?.cost ?? null;
  const nanoUsd = priced.reduce((sum, attempt) => sum + BigInt(attempt.cost?.nanoUsd ?? "0"), 0n);
  return {
    ...last,
    usage: counted.length > 0 && (failed || counted.length === attempts.length) ? usage : null,
    cost: basis !== null && (failed || priced.length === attempts.length) ? { ...basis, nanoUsd: nanoUsd.toString() } : null,
  };
}

/** @throws {never} */
export function labelFailure(evidence: ScannerEvidence, label: string): ScannerEvidence {
  return evidence.failure === undefined ? evidence : { ...evidence, failure: `${label}:${evidence.failure}` };
}

/** @throws {never} */
export function passOf(kind: ReviewPass["kind"], index: number, call: PlannedCall, evidence: ScannerEvidence, attempts: number): ReviewPass {
  return {
    kind,
    index,
    inputSha256: call.inputSha256,
    items: call.items,
    estimatedTokens: call.estimatedTokens,
    runId: evidence.review.runId,
    status: evidence.review.status,
    verdict: evidence.review.verdict,
    providerRequestId: evidence.providerRequestId,
    responseSha256: evidence.responseSha256,
    usage: evidence.usage,
    cached: false,
    attempts,
  };
}

/** @throws {never} */
export function failedReview(evidence: ScannerEvidence, inventorySha256: string, passes: ReadonlyArray<ReviewPass>): ScannerEvidence {
  return { ...evidence, review: { ...evidence.review, inputManifestSha256: inventorySha256 }, passes };
}

const VERDICTS = ["no-findings", "findings", "malicious-suspected"] as const;
const COVERAGES = ["complete", "partial", "missing"] as const;

function worstOf<T extends string>(order: readonly [T, T, T], values: ReadonlyArray<T>): T {
  return order[worstRank(values.map((value) => order.indexOf(value)))] ?? order[2];
}

/** @throws {never} */
export function combine(inventorySha256: string, batchResults: ReadonlyArray<ScannerEvidence>, last: ScannerEvidence, passes: ReadonlyArray<ReviewPass>): ScannerEvidence {
  const results = [...batchResults, last];
  const completed = results.every((result) => result.review.status === "completed");
  const coverage = completed
    ? (Object.fromEntries(SCAN_REVIEW_AREAS.map((area) => [area, worstOf(COVERAGES, results.map((result) => result.coverage?.[area] ?? "missing"))])) as ScannerEvidence["coverage"])
    : null;
  const verifiedCoverage = completed
    ? (Object.fromEntries(SCAN_REVIEW_AREAS.map((area) => [area, worstCoverage(results.map((result) => result.verifiedCoverage?.[area] ?? "missing"))])) as Record<ScanArea, VerifiedCoverage>)
    : undefined;
  const verdict = completed ? worstOf(VERDICTS, results.map((result) => result.review.verdict ?? "no-findings")) : null;
  const findings = completed ? results.flatMap((result) => result.findings) : [];
  const matches = completed ? results.flatMap((result) => result.matches ?? []) : [];
  const usage = results.every((result) => result.usage !== null)
    ? results.reduce(
        (sum, result) => ({
          uncachedInput: sum.uncachedInput + (result.usage?.uncachedInput ?? 0),
          cachedInput: sum.cachedInput + (result.usage?.cachedInput ?? 0),
          cacheCreation: sum.cacheCreation + (result.usage?.cacheCreation ?? 0),
          output: sum.output + (result.usage?.output ?? 0),
        }),
        { uncachedInput: 0, cachedInput: 0, cacheCreation: 0, output: 0 },
      )
    : null;
  const cost = results.every((result) => result.cost !== null)
    ? { basis: "operator-rate-estimate" as const, nanoUsd: results.reduce((sum, result) => sum + BigInt(result.cost?.nanoUsd ?? "0"), 0n).toString(), rateCardSha256: last.cost?.rateCardSha256 ?? "" }
    : null;
  return {
    review: { ...last.review, inputManifestSha256: inventorySha256, status: completed ? "completed" : "failed", verdict, findingCount: findings.length },
    promptSha256: sha256Of(results.map((result) => result.promptSha256).join("\n")),
    responseSha256: completed ? sha256Of(results.map((result) => result.responseSha256).join("\n")) : null,
    providerRequestId: last.providerRequestId,
    returnedModel: last.returnedModel,
    coverage,
    coverageGaps: completed ? results.flatMap((result) => result.coverageGaps ?? []) : [],
    ...(verifiedCoverage === undefined ? {} : { verifiedCoverage }),
    confidence: completed ? Math.min(...results.map((result) => result.confidence ?? 0)) : null,
    findings,
    matches,
    usage,
    cost,
    visibilityGaps: [...new Set(results.flatMap((result) => result.visibilityGaps))].filter((gap) => {
      if (verifiedCoverage === undefined) return true;
      const [reviewer, area, state] = gap.split(":");
      return reviewer !== last.review.reviewer || area === undefined || !Object.hasOwn(verifiedCoverage, area) || verifiedCoverage[area as ScanArea] === state;
    }),
    passes,
  };
}
