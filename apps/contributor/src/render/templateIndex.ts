// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"; spec/contributor/publication.md, "The server renders only template files whose bytes match the index digest"; spec/security/admission.md, "An assessment is bound to its queued revision, commit and template"
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { Option, Schema } from "effect";
import { type Role, templatePaths } from "./fields.ts";
import { type SkillFile, comparePaths } from "./render.ts";

export const sourceRepository = "SlopDotCash/slopdotcash";

export const guideRendererPaths = [
  "scripts/render-install-guide.mjs",
  "src/lib/install-command.ts",
  "skills/project-contributor-template/scripts/skill-authority.mjs",
] as const;

export const rendererSourcePaths = [
  ...guideRendererPaths,
  "src/lib/project-skill-publication.mjs",
  "src/lib/project-skill.mjs",
  "src/lib/project-schema.mjs",
] as const;

export const acceptedRevisions = [
  "any committed template revision in the canonical GitHub repository, without main ancestry or release-status requirements",
] as const;

export const maxTemplateFiles = 32;
export const maxTemplateFileBytes = 1_048_576;

const reservedTemplatePaths: ReadonlyArray<string> = ["PROVENANCE.json", "project.json"];

const Sha256Hex = Schema.String.pipe(Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/u)));
const CommitSha = Schema.String.pipe(Schema.check(Schema.isPattern(/^[0-9a-f]{40}$/u)));
const RevisionStatus = Schema.Literals(["committed", "working-tree"]);
const FileDigestSchema = Schema.Struct({ path: Schema.String, sha256: Sha256Hex });
const TemplateGroupSchema = Schema.Struct({ sourcePath: Schema.String, files: Schema.Array(FileDigestSchema) });

export const TemplateIndex = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  repository: Schema.Literal(sourceRepository),
  commit: CommitSha,
  templateSha256: Sha256Hex,
  revisionStatus: RevisionStatus,
  contributor: TemplateGroupSchema,
  reviewer: TemplateGroupSchema,
  renderer: Schema.Struct({
    paths: Schema.Array(Schema.String),
    sources: Schema.Array(FileDigestSchema),
    revisionStatus: RevisionStatus,
  }),
  acceptedRevisions: Schema.Array(Schema.String),
});

export type TemplateIndex = typeof TemplateIndex.Type;
export type TemplateGroup = typeof TemplateGroupSchema.Type;
export type FileDigest = typeof FileDigestSchema.Type;

export interface TemplateInputs {
  readonly contributor: TemplateGroup;
  readonly reviewer: TemplateGroup;
  readonly rendererSources: ReadonlyArray<FileDigest>;
  readonly acceptedRevisions: ReadonlyArray<string>;
}

export type TemplateGroupResult = { readonly kind: "group"; readonly group: TemplateGroup } | { readonly kind: "unboundedTree" };

export type DecodedIndex =
  | { readonly kind: "decoded"; readonly index: TemplateIndex }
  | { readonly kind: "notJson" }
  | { readonly kind: "invalidShape" }
  | { readonly kind: "wrongTemplatePath"; readonly role: Role }
  | { readonly kind: "unboundedTree"; readonly role: Role }
  | { readonly kind: "wrongRendererSources" }
  | { readonly kind: "templateSha256Mismatch" };

export type VerifiedFiles =
  | { readonly kind: "verified"; readonly files: ReadonlyArray<SkillFile> }
  | { readonly kind: "missing" | "tooLarge" | "digestMismatch"; readonly path: string };

const encoder = new TextEncoder();
const roles: ReadonlyArray<Role> = ["contributor", "reviewer"];

interface NodeHasher {
  update(data: Uint8Array): NodeHasher;
  digest(encoding: "hex"): string;
}

interface NodeCrypto {
  createHash(algorithm: "sha256"): NodeHasher;
}

function isNodeCrypto(value: unknown): value is NodeCrypto {
  return typeof value === "object" && value !== null && "createHash" in value && typeof value.createHash === "function";
}

function builtinSha256(): NodeCrypto | undefined {
  if (typeof globalThis.process !== "object" || globalThis.process === null) return undefined;
  const loader: unknown = Reflect.get(globalThis.process, "getBuiltinModule");
  if (typeof loader !== "function") return undefined;
  const loaded: unknown = (loader as (name: string) => unknown)("node:crypto");
  return isNodeCrypto(loaded) ? loaded : undefined;
}

const nativeCrypto = builtinSha256();

/** @throws {never} */
export function sha256Hex(bytes: Uint8Array): string {
  return nativeCrypto !== undefined ? nativeCrypto.createHash("sha256").update(bytes).digest("hex") : bytesToHex(sha256(bytes));
}

const digests = (files: ReadonlyArray<FileDigest>) => files.map(({ path, sha256 }) => ({ path, sha256 }));

/** @throws {never} */
export function templateSha256(inputs: TemplateInputs): string {
  const group = ({ sourcePath, files }: TemplateGroup) => ({ sourcePath, files: digests(files) });
  return sha256Hex(
    encoder.encode(
      JSON.stringify({
        contributor: group(inputs.contributor),
        reviewer: group(inputs.reviewer),
        rendererSources: digests(inputs.rendererSources),
        acceptedRevisions: [...inputs.acceptedRevisions],
      }),
    ),
  );
}

const caseFoldSpecials: Readonly<Record<string, string>> = {
  "\u00b5": "\u03bc",
  "\u00df": "ss",
  "\u0149": "\u02bcn",
  "\u017f": "s",
  "\u0345": "\u03b9",
  "\u03c2": "\u03c3",
  "\u03d0": "\u03b2",
  "\u03d1": "\u03b8",
  "\u03d5": "\u03c6",
  "\u03d6": "\u03c0",
  "\u03f0": "\u03ba",
  "\u03f1": "\u03c1",
  "\u03f5": "\u03b5",
  "\u0587": "\u0565\u0582",
  "\u1c80": "\u0432",
  "\u1c81": "\u0434",
  "\u1c82": "\u043e",
  "\u1c83": "\u0441",
  "\u1c84": "\u0442",
  "\u1c85": "\u0442",
  "\u1c86": "\u044a",
  "\u1c87": "\u0463",
  "\u1c88": "\ua64b",
  "\u1e9b": "\u1e61",
  "\u1e9e": "ss",
  "\u1fb3": "\u03b1\u03b9",
  "\u1fbe": "\u03b9",
  "\u1fc3": "\u03b7\u03b9",
  "\u1ff3": "\u03c9\u03b9",
  "\ufb00": "ff",
  "\ufb01": "fi",
  "\ufb02": "fl",
  "\ufb03": "ffi",
  "\ufb04": "ffl",
  "\ufb05": "st",
  "\ufb06": "st",
  "\ufb13": "\u0574\u0576",
  "\ufb14": "\u0574\u0565",
  "\ufb15": "\u0574\u056b",
  "\ufb16": "\u057e\u0576",
  "\ufb17": "\u0574\u056d",
};

function pathIdentity(path: string): string {
  return [...path.normalize("NFC").toLowerCase()]
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      if (code >= 0xab70 && code <= 0xabbf) return String.fromCodePoint(code - 0x97d0);
      return caseFoldSpecials[character] ?? character;
    })
    .join("");
}

function safeTemplatePath(path: string): string | undefined {
  if (path.length === 0) return undefined;
  const normalized = path.replaceAll("\\", "/");
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) return undefined;
  if (normalized.normalize("NFC") !== normalized) return undefined;
  if (reservedTemplatePaths.some((reserved) => pathIdentity(reserved) === pathIdentity(normalized))) return undefined;
  return normalized;
}

function boundedTree(paths: ReadonlyArray<string>): boolean {
  if (paths.length === 0 || paths.length > maxTemplateFiles) return false;
  const identities = new Set<string>(reservedTemplatePaths.map(pathIdentity));
  const normalizedPaths: string[] = [];
  for (let index = 0; index < paths.length; index += 1) {
    const path = paths[index] ?? "";
    if (index > 0 && comparePaths(paths[index - 1] ?? "", path) >= 0) return false;
    const normalized = safeTemplatePath(path);
    if (normalized === undefined || identities.has(pathIdentity(normalized))) return false;
    identities.add(pathIdentity(normalized));
    normalizedPaths.push(normalized);
  }
  for (const normalized of normalizedPaths) {
    const segments = normalized.split("/");
    for (let depth = 1; depth < segments.length; depth += 1) {
      if (identities.has(pathIdentity(segments.slice(0, depth).join("/")))) return false;
    }
  }
  return true;
}

/** @throws {never} */
export function templateGroup(role: Role, files: ReadonlyArray<SkillFile>): TemplateGroupResult {
  const sorted = [...files].sort((left, right) => comparePaths(left.path, right.path));
  if (!boundedTree(sorted.map((file) => file.path))) return { kind: "unboundedTree" };
  return {
    kind: "group",
    group: { sourcePath: templatePaths[role], files: sorted.map(({ path, bytes }) => ({ path, sha256: sha256Hex(bytes) })) },
  };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function decodeTemplateIndex(text: string): DecodedIndex {
  const json = parsed(text);
  if (json === undefined) return { kind: "notJson" };
  const decoded = Schema.decodeUnknownOption(TemplateIndex)(json);
  if (Option.isNone(decoded)) return { kind: "invalidShape" };
  const index = decoded.value;
  for (const role of roles) {
    if (index[role].sourcePath !== templatePaths[role]) return { kind: "wrongTemplatePath", role };
    if (!boundedTree(index[role].files.map((file) => file.path))) return { kind: "unboundedTree", role };
  }
  const sourcePaths = index.renderer.sources.map((source) => source.path);
  if (sourcePaths.length !== rendererSourcePaths.length || sourcePaths.some((path, n) => path !== rendererSourcePaths[n]))
    return { kind: "wrongRendererSources" };
  const recomputed = templateSha256({
    contributor: index.contributor,
    reviewer: index.reviewer,
    rendererSources: index.renderer.sources,
    acceptedRevisions: index.acceptedRevisions,
  });
  return recomputed === index.templateSha256 ? { kind: "decoded", index } : { kind: "templateSha256Mismatch" };
}

/** @throws {never} */
export function templateFilePath(group: TemplateGroup, file: FileDigest): string {
  return `${group.sourcePath}/${file.path.replaceAll("\\", "/")}`;
}

/** @throws {never} */
export function verifyTemplateFiles(group: TemplateGroup, fetched: ReadonlyMap<string, Uint8Array>): VerifiedFiles {
  const files: SkillFile[] = [];
  for (const file of group.files) {
    const path = templateFilePath(group, file);
    const bytes = fetched.get(path);
    if (bytes === undefined) return { kind: "missing", path };
    if (bytes.length > maxTemplateFileBytes) return { kind: "tooLarge", path };
    if (sha256Hex(bytes) !== file.sha256) return { kind: "digestMismatch", path };
    files.push({ path: file.path.replaceAll("\\", "/"), bytes });
  }
  return { kind: "verified", files };
}
