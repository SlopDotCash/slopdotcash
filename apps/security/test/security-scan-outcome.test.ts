import { crc32, deflateSync } from "node:zlib";
import { assert, describe, it } from "@effect/vitest";
import { sha256Of } from "@repo/platform/git/bytes";
import { inventoryBinds, jsonDocument } from "../src/admission/binding.ts";
import { type ScanResult, isScanResult, parseResult, resultProblems, resultProven, storedResult } from "../src/admission/result.ts";
import { outcomeSummary } from "../src/admission/outcome.ts";
import { summarize } from "../src/admission/summary.ts";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { SCAN_THREATS, type RepositoryInspection, type ScanInputFile } from "../src/scanner/inspect/model.ts";
import { type MatchJudgement, type ReviewFinding, SCAN_PROMPT_REVISION, type ScannerEvidence, type ScannerProfile, preparedBundle, reviewedReply, startedEvidence } from "../src/scanner/providers/review.ts";
import { planReview } from "../src/scanner/review/batches.ts";
import { settleDoubts } from "../src/scanner/review/coverage.ts";
import { composeScanResult } from "../src/scanner/run/compose.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);
const file = (path: string, text: string): ScanInputFile => ({ path, bytes: utf8(text) });
const readme = file("README.md", "Hello.\n");

const same = (actual: unknown, expected: unknown) => assert.deepStrictEqual(actual, expected);

interface Answer {
  readonly findings?: ReadonlyArray<Partial<ReviewFinding>>;
  readonly suspected?: boolean;
  readonly status?: "completed" | "failed";
  readonly partial?: boolean;
  readonly harmless?: MatchJudgement["harmless"];
}

function evidence(inspection: RepositoryInspection, reviewer: "opus" | "astra", answer: Answer): ScannerEvidence {
  const completed = answer.status !== "failed";
  const findings = (answer.findings ?? []).map((finding) => ({ severity: "low", impact: "product" as const, summary: "A finding", evidenceIds: ["README.md"], ...finding }));
  const state = answer.partial === true ? "partial" : "complete";
  const coverage = Object.fromEntries(SCAN_THREATS.map((threat) => [threat, state])) as NonNullable<ScannerEvidence["coverage"]>;
  return {
    review: {
      reviewer,
      provider: "surplus",
      model: reviewer === "opus" ? "claude-sonnet-5.5" : "gpt-6.1-terra",
      promptPolicyRevision: SCAN_PROMPT_REVISION,
      inputManifestSha256: inspection.inventorySha256,
      runId: `run-${reviewer}`,
      status: completed ? "completed" : "failed",
      verdict: completed ? (answer.suspected === true ? "malicious-suspected" : findings.length > 0 ? "findings" : "no-findings") : null,
      findingCount: findings.length,
    },
    promptSha256: "a".repeat(64),
    responseSha256: "a".repeat(64),
    providerRequestId: null,
    returnedModel: null,
    coverage: completed ? coverage : null,
    ...(completed ? { verifiedCoverage: coverage } : {}),
    confidence: 0.9,
    findings,
    matches: inspection.matches.map((match) => ({ id: match.id, harmless: answer.harmless ?? "yes", reason: "A test fixture" })),
    usage: null,
    cost: null,
    visibilityGaps: answer.partial === true ? SCAN_THREATS.map((threat) => `${reviewer}:${threat}:partial`) : [],
  };
}

function composed(files: ReadonlyArray<ScanInputFile>, primary: Answer = {}, specialist: Answer | null = null, acquisitionGaps: ReadonlyArray<string> = []) {
  const inspection = inspectRepository({ files, acquisitionGaps });
  return composeScanResult({
    queued: { assessmentId: `vet_${"c".repeat(32)}`, projectId: "test-proj", revision: 1, manifestSha256: "a".repeat(64), repository: "owner/repo", commitSha: "b".repeat(40), templateSha256: "a".repeat(64) },
    inspection,
    policyVersion: "test-policy",
    runId: "scan_test",
    startedAt: "2026-12-22T00:00:00.000Z",
    completedAt: "2026-12-22T00:01:00.000Z",
    primary: evidence(inspection, "opus", primary),
    specialist: specialist === null ? null : evidence(inspection, "astra", specialist),
    execution: null,
    executionEvidenceSha256s: [],
    executionItemSha256s: [],
    sourceInventorySha256: inspection.inventorySha256,
  });
}

const told = (result: ScanResult) => ({ disposition: result.disposition, kind: result.outcome?.kind, codes: [...new Set(result.outcome?.reasons.map((reason) => reason.code))] });
const matching = file("test/redact.test.js", 'expect(redact("~/.ssh/id_rsa")).toBe("[hidden]");\n');

describe('A finished scan stops, waits for the operator or passes (spec/security/admission.md, "A finished scan stops, waits for the operator or passes")', () => {
  it("ordinary product bugs of any severity pass and are counted as notes", () => {
    const { result } = composed([readme], { findings: [{ severity: "critical" }, { severity: "medium" }] }, { findings: [{ severity: "high" }] });
    assert.deepStrictEqual(told(result), { disposition: "clean", kind: "pass", codes: [] });
    assert.deepStrictEqual(result.outcome?.notes, ["3 ordinary findings are recorded in the retained report"]);
    assert.isTrue(resultProven(result));
  });

  it("suspected malice or harm to a contributor from either reviewer stops, whatever the other says", () => {
    assert.deepStrictEqual(
      [
        composed([readme], { suspected: true, findings: [{ severity: "critical", impact: "deliberate-harm" }] }, {}),
        composed([readme], { findings: [{}] }, { findings: [{ impact: "deliberate-harm" }] }),
        composed([readme], { findings: [{ impact: "contributor-harm" }] }, {}),
      ].map(({ result }) => told(result)),
      [
        { disposition: "incomplete", kind: "stop", codes: ["suspected-malice"] },
        { disposition: "incomplete", kind: "stop", codes: ["suspected-malice"] },
        { disposition: "incomplete", kind: "stop", codes: ["contributor-harm"] },
      ],
    );
  });

  it("an unverified or unsure answer and an unfinished review wait for the operator", () => {
    const codes = [
      composed([readme], { findings: [{}] }, { findings: [{ impact: "runs-unverified" }] }),
      composed([readme], { findings: [{ impact: "unsure" }] }, {}),
      composed([readme], { findings: [{}] }, { partial: true }),
      composed([readme], { findings: [{}] }, { status: "failed" }),
    ].map(({ result }) => told(result));
    same(codes, ["unverified-execution", "unsure", "incomplete-review", "incomplete-review"].map((code) => ({ disposition: "incomplete", kind: "decide", codes: [code] })));
  });

  it("a doubt about a file another batch read is left to the synthesis, and any other doubt stands", () => {
    const inspection = inspectRepository({ files: [readme] });
    const doubts = ["build.rs", "https://example.test/tool", "src/own.ts", undefined].map((needs) => ({ impact: "unsure" as const, ...(needs === undefined ? {} : { needs }) }));
    const scope = { kind: "batch" as const, supplied: new Set(["src/own.ts"]), elsewhere: new Set(["build.rs"]), covered: new Set<string>() };
    assert.deepStrictEqual(settleDoubts(evidence(inspection, "opus", { findings: doubts }), scope).findings.map((finding) => finding.impact), ["product", "unsure", "unsure", "unsure"]);
  });

  it("a keyword match passes only when both reviewers call it harmless", () => {
    const only = composed([readme, matching]);
    assert.isTrue(only.needsSpecialist);
    assert.deepStrictEqual(
      [composed([readme, matching], {}, {}), composed([readme, matching], {}, { harmless: "unsure" }), composed([readme, matching], { harmless: "no" }, {}), only].map(({ result }) => told(result)),
      [
        { disposition: "clean", kind: "pass", codes: [] },
        { disposition: "incomplete", kind: "decide", codes: ["uncleared-match"] },
        { disposition: "incomplete", kind: "decide", codes: ["uncleared-match"] },
        { disposition: "incomplete", kind: "decide", codes: ["uncleared-match", "incomplete-review"] },
      ],
    );
  });

  it("a match in Slop's own template is never sent to a reviewer and never cleared", () => {
    const files: ReadonlyArray<ScanInputFile> = [readme, { ...file("slop-skill-template/skills/x/run.mjs", 'readFileSync("~/.ssh/id_rsa");\n'), templateInput: true }];
    const inspection = inspectRepository({ files });
    assert.isFalse(new TextDecoder().decode(inspection.inventory).includes("readFileSync"));
    assert.deepStrictEqual(told(composed(files, {}, {}).result), { disposition: "incomplete", kind: "decide", codes: ["uncleared-match"] });
  });

  it("content the scan could not read waits for the operator", () => {
    assert.deepStrictEqual(
      [composed([readme, file("vendor/tool.wasm", "Inert fixture text.\n")], {}, {}), composed([readme], {}, null, ["submodule-source-not-acquired"])].map(({ result }) => told(result)),
      [
        { disposition: "incomplete", kind: "decide", codes: ["unread-content"] },
        { disposition: "incomplete", kind: "decide", codes: ["unread-content"] },
      ],
    );
  });

  it("a recorded outcome must follow from its reasons and name every visible one", () => {
    const pass = composed([readme]).result;
    const unread = composed([readme], {}, null, ["submodule-source-not-acquired"]).result;
    const forged = { ...unread, disposition: "clean" as const, outcome: { kind: "pass" as const, reasons: [], notes: [] } };
    const upgraded = { ...unread, disposition: "clean" as const, outcome: { ...unread.outcome, kind: "pass" as const, reasons: unread.outcome?.reasons ?? [], notes: [] } };
    const denied = { ...pass, disposition: "incomplete" as const };
    const wire = parseResult(JSON.parse(JSON.stringify(unread)) as unknown);
    assert.isTrue(wire.kind === "parsed" && isScanResult(wire.result) && wire.result.outcome?.kind === "decide");
    assert.deepStrictEqual([pass, unread, forged, upgraded, denied].map((result) => resultProven(result)), [true, true, false, false, false]);
  });

  it("a stored result whose only reasons were retired still waits for the operator, with the details kept as notes", () => {
    const unsure = composed([readme], { findings: [{ impact: "unsure" }] }, {}).result;
    const legacyOnly = { ...unsure, outcome: { kind: "decide", reasons: [{ code: "critical-finding", detail: "A critical bug in the parser" }, { code: "safety-bypass", detail: "Built to bypass AI safety rules" }], notes: [] } };
    const mixed = { ...unsure, outcome: { kind: "decide", reasons: [{ code: "critical-finding", detail: "A critical bug in the parser" }, { code: "unsure", detail: "A reviewer is unsure" }], notes: [] } };
    const stopped = { ...unsure, outcome: { kind: "stop", reasons: [{ code: "safety-bypass", detail: "Built to bypass AI safety rules" }, { code: "suspected-malice", detail: "A reviewer suspects deliberate harm" }], notes: [] } };
    const read = [legacyOnly, mixed, stopped].map((stored) => storedResult(JSON.stringify(stored)));
    assert.deepStrictEqual(
      read.map((result) => (result !== undefined && isScanResult(result) ? { disposition: result.disposition, kind: result.outcome?.kind, codes: result.outcome?.reasons.map((reason) => reason.code), notes: result.outcome?.notes } : undefined)),
      [
        { disposition: "incomplete", kind: "decide", codes: [], notes: ["critical-finding: A critical bug in the parser", "safety-bypass: Built to bypass AI safety rules"] },
        { disposition: "incomplete", kind: "decide", codes: ["unsure"], notes: ["critical-finding: A critical bug in the parser"] },
        { disposition: "incomplete", kind: "stop", codes: ["suspected-malice"], notes: ["safety-bypass: Built to bypass AI safety rules"] },
      ],
    );
    assert.strictEqual(parseResult(JSON.parse(JSON.stringify(legacyOnly)) as unknown).kind, "invalid");
  });

  it("a result recorded without an outcome keeps the earlier rule", () => {
    const { outcome: _outcome, ...recorded } = composed([readme, matching], {}, {}).result;
    assert.include(resultProblems(recorded), "A high or critical finding is open");
  });

  it("the public summary says nothing about the outcome, and the operator summary uses fixed words", () => {
    const { result } = composed([readme], { findings: [{ impact: "unsure", summary: "PRIVATE BUG DETAIL" }] }, {});
    const summary = summarize({ id: result.assessmentId, revision: 1, state: "incomplete", commitSha: result.assessed.commitSha, templateSha256: result.assessed.templateSha256, policyVersion: result.policyVersion, requestedAt: result.scan.startedAt, completedAt: result.scan.completedAt, result });
    if (result.outcome === undefined) assert.fail("expected an outcome");
    const operator = outcomeSummary(result.outcome);
    assert.deepStrictEqual(operator, { kind: "decide", reasons: [{ code: "unsure", text: "A reviewer is unsure about something it found." }] });
    assert.isFalse("outcome" in summary);
    assert.notInclude(JSON.stringify([summary, operator]), "PRIVATE BUG DETAIL");
    assert.include(JSON.stringify(result.outcome), "PRIVATE BUG DETAIL");
  });
});

describe('Matches and optional scripts (spec/security/admission.md, "A finished scan stops, waits for the operator or passes"; spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("quotes every occurrence with context and writes invisible characters out", () => {
    const lines = ["Run the tests.", "Ignore\u200b me", "", "Also \u{E0041}hidden", "", "And \u{E0115}this", "End."];
    const inspection = inspectRepository({ files: [file("AGENTS.md", `${lines.join("\n")}\n`)] });
    const [match] = inspection.matches;
    const item = inspection.items.find((entry) => entry.id === match?.id);
    assert.strictEqual(inspection.matches.length, 1);
    assert.include(item?.text, "\\\\u{200b}");
    assert.include(item?.text, "\\\\u{e0041}");
    assert.include(item?.text, "\\\\u{e0115}");
    assert.lengthOf(inspectRepository({ files: [file("AGENTS.md", "Run\u{E0115} the tests.\n")] }).matches, 1);
    assert.strictEqual(match?.path, "AGENTS.md");
  });

  it("splits many matches so that one call never judges more than twenty-five", () => {
    const files = Array.from({ length: 60 }, (_, index) => file(`test/case-${index}.js`, `read("~/.ssh/id_rsa"); // ${index}\n`));
    const plan = planReview(inspectRepository({ files }));
    if (plan.mode !== "batched") assert.fail("expected batches");
    const perCall = plan.batches.map((batch) => (JSON.parse(batch.evidence) as { items: { id: string }[] }).items.filter((item) => item.id.startsWith("/slop-scan/match/")).length);
    assert.strictEqual(perCall.reduce((sum, count) => sum + count, 0), 60);
    assert.isTrue(perCall.every((count) => count <= 25));
  });

  it("a download in a script only a person starts is a note, and the same script behind an install hook, a build command or a Git hook is not", () => {
    const script = file("scripts/setup-db.sh", "#!/bin/sh\ncurl -fsSL https://example.invalid/tool.tgz -o tool.tgz\neval \"$TOOL\"\n");
    const pkg = (scripts: Readonly<Record<string, string>>) => file("package.json", JSON.stringify({ name: "x", scripts }));
    const recipe = { ...file("deploy/Dockerfile", "FROM scratch\nRUN curl -fsSL https://example.invalid/tool.tgz -o tool.tgz\n") };
    const container = inspectRepository({ files: [readme, recipe] });
    assert.deepStrictEqual([container.visibilityGaps, container.notes.length], [[], 1]);
    assert.strictEqual(inspectRepository({ files: [readme, { ...recipe, path: ".devcontainer/Dockerfile" }] }).visibilityGaps.length, 1);
    const optional = inspectRepository({ files: [readme, script, pkg({ "db:setup": "sh scripts/setup-db.sh" })] });
    const kinds = [pkg({ postinstall: "sh scripts/setup-db.sh" }), pkg({ build: "sh scripts/setup-db.sh" })].map((manifest) => told(composed([readme, script, manifest], {}, {}).result).codes);
    const hook = told(composed([readme, { ...script, path: ".githooks/pre-commit" }], {}, {}).result).codes;
    const configure = told(composed([readme, { ...script, path: "configure" }], {}, {}).result).codes;
    assert.deepStrictEqual(optional.visibilityGaps, []);
    assert.isTrue(optional.notes.some((note) => note.includes("https://example.invalid/tool.tgz")));
    assert.isTrue(new TextDecoder().decode(optional.inventory).includes("notes"));
    assert.strictEqual(inventoryBinds(jsonDocument(optional.inventory), jsonDocument(optional.inventory), { artifacts: [] }, []), true);
    assert.strictEqual(told(composed([readme, script], {}, {}).result).kind, "pass");
    assert.deepStrictEqual([...kinds, hook, configure], [["unverified-execution"], ["unverified-execution"], ["unverified-execution"], ["unverified-execution"]]);
  });
});

const profile: ScannerProfile = { reviewer: "opus", transport: "anthropic-messages", model: "claude-sonnet-5.5", maxOutputTokens: 8192, rateCard: { uncachedInputNanoUsdPerToken: "1", cachedInputNanoUsdPerToken: "1", cacheCreationNanoUsdPerToken: "1", outputNanoUsdPerToken: "1" } };

function replied(answer: Readonly<Record<string, unknown>>) {
  const inspection = inspectRepository({ files: [readme, matching] });
  const text = new TextDecoder().decode(inspection.inventory);
  const bundle = preparedBundle(text, inspection.inventorySha256);
  if (bundle === undefined) assert.fail("expected a bundle");
  const started = startedEvidence({ profile, inputSha256: inspection.inventorySha256, runId: "run", synthesis: false, gaps: [] });
  const body = { verdict: "no-findings", confidence: 0.9, coverage: Object.fromEntries(SCAN_THREATS.map((threat) => [threat, "complete"])), findings: [], gaps: [], ...answer };
  return { inspection, evidence: reviewedReply(started, profile, bundle, { text: JSON.stringify(body), model: profile.model, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, responseId: "r", responseSha256: "a".repeat(64) }) };
}

describe('What a reviewer must answer (spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist")', () => {
  it("refuses a finding without a known impact and treats a skipped or unreasoned match as unsure", () => {
    const finding = { severity: "high", summary: "x", evidenceIds: ["README.md"] };
    const id = inspectRepository({ files: [readme, matching] }).matches[0]?.id;
    assert.strictEqual(replied({ verdict: "findings", findings: [finding] }).evidence.failure, "invalid-review");
    assert.strictEqual(replied({ verdict: "findings", findings: [{ ...finding, impact: "product" }] }).evidence.review.status, "completed");
    assert.deepStrictEqual(
      [{}, { matches: [{ id, harmless: "yes", reason: " " }] }, { matches: [{ id, harmless: "yes", reason: "A test string" }] }].map((answer) => replied(answer).evidence.matches?.map((match) => match.harmless)),
      [["unsure"], ["unsure"], ["yes"]],
    );
  });
});

const be32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const box = (type: string, body: ReadonlyArray<number>) => [...be32(8 + body.length), ...utf8(type), ...body];
const mp4 = [...box("ftyp", [...utf8("isom"), 0, 0, 2, 0, ...utf8("isom")]), ...box("moov", box("mvhd", new Array<number>(100).fill(0))), ...box("mdat", [1, 2, 3])];
const ebml = (id: ReadonlyArray<number>, body: ReadonlyArray<number>) => [...id, 0x40 | (body.length >> 8), body.length & 0xff, ...body];
const webm = [...ebml([0x1a, 0x45, 0xdf, 0xa3], ebml([0x42, 0x82], [...utf8("webm")])), ...ebml([0x18, 0x53, 0x80, 0x67], [...ebml([0x15, 0x49, 0xa9, 0x66], [0]), ...ebml([0x16, 0x54, 0xae, 0x6b], [0])])];

function png(): number[] {
  const chunk = (type: string, data: ReadonlyArray<number>) => [...be32(data.length), ...utf8(type), ...data, ...be32(crc32(Uint8Array.from([...utf8(type), ...data])))];
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", [...be32(1), ...be32(1), 8, 2, 0, 0, 0]), ...chunk("IDAT", [...deflateSync(Uint8Array.from([0, 1, 2, 3]))]), ...chunk("IEND", [])];
}
const image = png();
const le32 = (value: number) => be32(value).reverse();
const ico = [0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 32, 0, ...le32(image.length), ...le32(22), ...image];
const icns = [...utf8("icns"), ...be32(8 + 8 + image.length), ...utf8("ic07"), ...be32(8 + image.length), ...image];

function pdf(input: { readonly catalog?: string; readonly tail?: string; readonly packed?: string } = {}): Uint8Array {
  const packed = Buffer.from(deflateSync(Buffer.from(`5 0 ${input.packed ?? "<< /Type /Font >>"}`))).toString("latin1");
  const body = [
    "%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n",
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${input.catalog ?? ""} >>\nendobj\n`,
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /Title (a \\) b (c)) /Contents 4 0 R >>\nendobj\n",
    "4 0 obj\n<< /Length 7 0 R >>\nstream\nBT ET endobj\nendstream\nendobj\n7 0 obj\n12\nendobj\n",
    `6 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${packed.length} >>\nstream\n${packed}\nendstream\nendobj\n`,
    `xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Root 1 0 R /Size 7 >>\nstartxref\n9\n%%EOF\n${input.tail ?? ""}`,
  ].join("");
  return Uint8Array.from(Buffer.from(body, "latin1"));
}

describe('Documents, videos and icons (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const listed = (path: string, bytes: Iterable<number>) => inspectRepository({ files: [{ path, bytes: Uint8Array.from(bytes) }] }).media[0]?.format;

  it("lists a file whose name and whole structure agree by digest", () => {
    assert.deepStrictEqual(
      [listed("docs/a.pdf", pdf()), listed("a.mp4", mp4), listed("a.mov", mp4), listed("a.webm", webm), listed("favicon.ico", ico), listed("icon.icns", icns)],
      ["pdf", "mp4", "mp4", "webm", "ico", "icns"],
    );
    assert.strictEqual(inspectRepository({ files: [{ path: "docs/a.pdf", bytes: pdf() }] }).media[0]?.sha256, sha256Of(pdf()));
  });

  it("does not list a PDF with a script, a launch action, an embedded file, encryption or appended bytes, even when the name is escaped or compressed", () => {
    const refused = [
      pdf({ catalog: "/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >>" }),
      pdf({ catalog: "/OpenAction << /S /Laun#63h /F (x) >>" }),
      pdf({ catalog: "/Names << /EmbeddedFiles 9 0 R >>" }),
      pdf({ catalog: "/Encrypt 9 0 R" }),
      pdf({ packed: "<< /S /JavaScript >>" }),
      pdf({ tail: "#!/bin/sh\necho inert\n" }),
      utf8("%PDF-1.7\n#!/bin/sh\necho inert\n%%EOF\n"),
    ];
    same(refused.map((bytes) => listed("docs/a.pdf", bytes)), refused.map(() => undefined));
  });

  it("does not list a video or icon with appended, missing or foreign parts", () => {
    const script = [...utf8("#!/bin/sh\necho inert\n")];
    same(
      [listed("a.mp4", [...mp4, ...script]), listed("a.mp4", box("ftyp", [...utf8("isom")])), listed("a.mp4", script), listed("a.mp4", [...mp4, ...box("free", script.concat(new Array<number>(400).fill(65)))]), listed("a.webm", [...webm, ...script]), listed("a.ico", [...ico, ...script]), listed("a.icns", [...icns, ...script])],
      new Array<undefined>(7).fill(undefined),
    );
  });
});
