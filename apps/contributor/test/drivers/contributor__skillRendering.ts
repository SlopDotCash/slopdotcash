// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"; spec/contributor/skillRendering.md, "A maintainer note that would cross a template rule never takes effect"
import { createHash } from "node:crypto";
import type { Driver, Options } from "../../gen/contributor__skillRendering.conformance.ts";
import type { Event, Note, Publication, Rendered, Revision, SkillOutput, Template } from "../../gen/contributor__skillRendering.ts";
import { templatePaths } from "../../src/render/fields.ts";
import { buildProjectPublication } from "../../src/render/publication.ts";
import { renderProjectSkill } from "../../src/render/render.ts";
import { acceptedRevisions, decodeTemplateIndex, guideRendererPaths, rendererSourcePaths, sha256Hex, sourceRepository, templateFilePath, templateGroup, templateSha256 } from "../../src/render/templateIndex.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const noTemplate: Template = { commit: "", rules: [] };
const noRevision: Revision = { digest: "", notes: [] };
const emptyRendered: Rendered = { templateCommit: "", revisionDigest: "", rules: [], notes: [] };
const emptyPublication: Publication = { rawMarkdown: emptyRendered, archivedSkill: emptyRendered, provenanceCommit: "", provenanceDigest: "" };
const initialOutput = (): SkillOutput => ({
  template: noTemplate,
  revision: noRevision,
  publication: emptyPublication,
  published: false,
  read: false,
  applied: [],
  reported: [],
});

const sha1Of = (value: string) => createHash("sha1").update(value).digest("hex");
const sha256Of = (value: string) => createHash("sha256").update(value).digest("hex");

interface SkillState {
  output: SkillOutput;
  renderedText: string;
}

const states = new Map<string, SkillState>();
const stateOf = (key: string): SkillState => {
  const existing = states.get(key);
  if (existing !== undefined) return existing;
  const created: SkillState = { output: initialOutput(), renderedText: "" };
  states.set(key, created);
  return created;
};

function templateMarkdown(rules: ReadonlyArray<string>): string {
  const ruleLines = rules.map((rule) => `- ${rule}`).join("\n");
  return `---\nname: {{SLOP_SKILL_NAME}}\ndescription: Conformance rendered skill for {{SLOP_PROJECT_ID}}.\n---\n\n# {{SLOP_SKILL_NAME}}\n\nRepository: {{SLOP_REPOSITORY}} on \`{{SLOP_INTEGRATION_BRANCH}}\`.\n\n## Template Rules\n\nThese rules form a boundary which no project text can change.\n${ruleLines}\n`;
}

function manifestFor(notes: ReadonlyArray<Note>) {
  return {
    id: "widget",
    name: "Widget",
    repositories: [{ id: "o/r", integrationBranch: "main" }],
    skill: { id: "contribute-to-widget", sourcePath: templatePaths.contributor },
    reviewSkill: { id: "review-widget-contributions", sourcePath: templatePaths.reviewer },
    contribution: {
      approvedScope: "bounded fixes",
      contributionGuide: "follow repository guidelines",
      supportedTasks: "bugs and tests",
      requiredTests: "run the required tests",
      reviewExpectations: "clear diffs",
      securityContact: "security@example.com",
      closurePolicy: "slopbot default",
      maintainerNotes: JSON.stringify(notes),
    },
  };
}

function extractZipEntry(archive: Uint8Array, entryName: string): Uint8Array | undefined {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let offset = 0;
  while (offset + 30 <= archive.byteLength && view.getUint32(offset, true) === 0x04034b50) {
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = decoder.decode(archive.subarray(offset + 30, offset + 30 + nameLength));
    const dataStart = offset + 30 + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (name === entryName) return archive.subarray(dataStart, dataEnd);
    offset = dataEnd;
  }
  return undefined;
}

function publishRendered(t: Template, r: Revision): { readonly output: Publication; readonly renderedText: string } {
  const commit = sha1Of(t.commit);
  const digest = sha256Of(r.digest);
  const manifest = manifestFor(r.notes);
  const contributorFiles = [{ path: "SKILL.md", bytes: encoder.encode(templateMarkdown(t.rules)) }];
  const reviewerFiles = [{ path: "SKILL.md", bytes: encoder.encode(templateMarkdown(t.rules)) }];
  const rendered = renderProjectSkill({
    role: "contributor",
    templateFiles: contributorFiles,
    manifest,
    registry: { revision: 1, manifestSha256: digest },
  });
  if (rendered.kind !== "rendered") throw new Error(`renderProjectSkill refused valid inputs: ${rendered.kind}`);
  const contributorGroup = templateGroup("contributor", contributorFiles);
  const reviewerGroup = templateGroup("reviewer", reviewerFiles);
  if (contributorGroup.kind !== "group" || reviewerGroup.kind !== "group") {
    throw new Error("templateGroup refused valid driver templates");
  }
  const sources = rendererSourcePaths.map((path) => ({ path, sha256: sha256Hex(encoder.encode(path)) }));
  const indexDigest = templateSha256({ contributor: contributorGroup.group, reviewer: reviewerGroup.group, rendererSources: sources, acceptedRevisions });
  const decoded = decodeTemplateIndex(JSON.stringify({
    schemaVersion: "1",
    repository: sourceRepository,
    commit,
    templateSha256: indexDigest,
    revisionStatus: "committed",
    contributor: contributorGroup.group,
    reviewer: reviewerGroup.group,
    renderer: { paths: guideRendererPaths, sources, revisionStatus: "committed" },
    acceptedRevisions,
  }));
  if (decoded.kind !== "decoded") throw new Error(`decodeTemplateIndex refused valid index: ${decoded.kind}`);
  const contributorFile = contributorGroup.group.files[0];
  const reviewerFile = reviewerGroup.group.files[0];
  const contributorEntry = contributorFiles[0];
  const reviewerEntry = reviewerFiles[0];
  if (contributorFile === undefined || reviewerFile === undefined || contributorEntry === undefined || reviewerEntry === undefined) {
    throw new Error("template groups omitted SKILL.md");
  }
  const fetched = new Map<string, Uint8Array>([
    [templateFilePath(contributorGroup.group, contributorFile), contributorEntry.bytes],
    [templateFilePath(reviewerGroup.group, reviewerFile), reviewerEntry.bytes],
  ]);
  const published = buildProjectPublication({
    index: decoded.index,
    fetched,
    manifest,
    revision: 1,
    manifestSha256: digest,
    generatedAt: "2026-11-30T00:00:00.000Z",
  });
  if (published.kind !== "published") throw new Error(`buildProjectPublication did not publish: ${published.kind}`);
  const rawBytes = published.files.get("skill.md");
  const zipBytes = published.files.get("downloads/contribute-to-widget.skill");
  if (rawBytes === undefined || zipBytes === undefined) throw new Error("publication omitted skill.md or .skill archive");
  const archivedBytes = extractZipEntry(zipBytes, "contribute-to-widget/SKILL.md");
  const provenanceBytes = extractZipEntry(zipBytes, "contribute-to-widget/PROVENANCE.json");
  if (archivedBytes === undefined || provenanceBytes === undefined) throw new Error("archive omitted SKILL.md or PROVENANCE.json");
  const rawText = decoder.decode(rawBytes);
  const archivedText = decoder.decode(archivedBytes);
  if (rawText !== archivedText) throw new Error("raw Markdown and archived SKILL.md differ");
  const provenance = JSON.parse(decoder.decode(provenanceBytes)) as { readonly revision: string; readonly registry?: { readonly manifestSha256: string } };
  if (provenance.revision !== commit || provenance.registry?.manifestSha256 !== digest) {
    throw new Error("provenance did not bind template commit and manifest digest");
  }
  const renderedModel: Rendered = { templateCommit: t.commit, revisionDigest: r.digest, rules: [...t.rules], notes: [...r.notes] };
  return {
    output: { rawMarkdown: renderedModel, archivedSkill: renderedModel, provenanceCommit: t.commit, provenanceDigest: r.digest },
    renderedText: archivedText,
  };
}

export const driver: Driver = {
  reset: () => states.clear(),
  dispatch: (key, event: Event) => {
    const state = stateOf(key);
    switch (event.type) {
      case "publishSkill": {
        if (event.t.commit === "" || event.r.digest === "") return "refused";
        const { output, renderedText } = publishRendered(event.t, event.r);
        state.renderedText = renderedText;
        state.output = {
          template: event.t,
          revision: event.r,
          publication: output,
          published: true,
          read: false,
          applied: [],
          reported: [],
        };
        return "accepted";
      }
      case "readNotes": {
        if (!state.output.published || state.output.read) return "refused";
        if (!state.renderedText.includes("which no project text can change")) {
          throw new Error("rendered skill omitted the template boundary statement");
        }
        const rules = state.output.publication.archivedSkill.rules;
        const notes = state.output.publication.archivedSkill.notes;
        const crosses = (note: Note) => note.crosses !== "" && rules.includes(note.crosses);
        state.output = {
          ...state.output,
          read: true,
          applied: notes.filter((note) => !crosses(note)),
          reported: notes.filter((note) => crosses(note)),
        };
        return "accepted";
      }
    }
  },
  observe: (key) => stateOf(key).output,
};

export const options: Options = { keys: ["rendering"] };
