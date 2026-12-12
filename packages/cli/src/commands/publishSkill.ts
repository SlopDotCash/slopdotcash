import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";

type SkillRoleName = "slop" | "slop-contributor" | "slop-maintainer";
type SkillSelection = SkillRoleName | "all";
type PublishAction = "validate" | "package" | "publish";
type RevisionStatus = "committed" | "working-tree";
type RegistryAlias = "clawhub" | "skills-sh" | "agentskills";

interface SkillRoleSpec {
  readonly name: SkillRoleName;
  readonly sourcePath: string;
  readonly publicPath: string;
  readonly label: string;
}

interface RegistryPreset {
  readonly id: RegistryAlias;
  readonly baseUrl: string;
  readonly baseUrlEnv: string;
  readonly path: string;
  readonly defaultTokenEnv: string;
  readonly installCommand: (name: SkillRoleName) => string;
}

interface ResolvedRegistry {
  readonly id: string;
  readonly endpoint: string;
  readonly tokenEnv: string;
  readonly installCommand: (name: SkillRoleName) => string;
}

interface ValidatedSkill {
  readonly name: SkillRoleName;
  readonly sourcePath: string;
  readonly canonicalUrl: string;
  readonly description: string;
  readonly author: string | null;
  readonly version: string | null;
  readonly bytes: number;
  readonly sha256: string;
  readonly digest: string;
  readonly revision: string;
  readonly revisionStatus: RevisionStatus;
  readonly content: string;
  readonly rawBytes: Buffer;
}

interface SkillSummary {
  readonly name: SkillRoleName;
  readonly sourcePath: string;
  readonly canonicalUrl: string;
  readonly description: string;
  readonly author: string | null;
  readonly version: string | null;
  readonly bytes: number;
  readonly sha256: string;
  readonly digest: string;
  readonly revision: string;
  readonly revisionStatus: RevisionStatus;
}

interface SkillPayload {
  readonly schemaVersion: "1";
  readonly name: SkillRoleName;
  readonly type: "skill-md";
  readonly description: string;
  readonly author: string | null;
  readonly version: string | null;
  readonly repository: string;
  readonly sourcePath: string;
  readonly revision: string;
  readonly revisionStatus: RevisionStatus;
  readonly canonicalUrl: string;
  readonly discoveryIndexUrl: string;
  readonly sha256: string;
  readonly digest: string;
  readonly content: string;
}

interface PublishReceipt {
  readonly name: SkillRoleName;
  readonly sha256: string;
  readonly digest: string;
  readonly revision: string;
  readonly revisionStatus: RevisionStatus;
  readonly endpoint: string;
  readonly installCommand: string;
  readonly published: boolean;
  readonly httpStatus?: number;
  readonly response?: unknown;
}

type ValidationOutcome =
  | { readonly ok: true; readonly skill: ValidatedSkill }
  | { readonly ok: false; readonly message: string };

const SOURCE_REPOSITORY = "SlopDotCash/slopdotcash";
const PUBLIC_SITE_ORIGIN = "https://slop.cash";
const DISCOVERY_SCHEMA = "https://schemas.agentskills.io/discovery/0.2.0/schema.json";
const DISCOVERY_INDEX_URL = `${PUBLIC_SITE_ORIGIN}/.well-known/agent-skills/index.json`;
const MAX_SKILL_NAME_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 1024;
const MAX_SKILL_FILE_BYTES = 1024 * 1024;
const ALLOWED_FRONTMATTER_KEYS: ReadonlySet<string> = new Set(["name", "description", "license", "allowed-tools", "metadata"]);
const COMMIT_PATTERN = /^[0-9a-f]{40}$/u;
const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/u;
const HYPHEN_NAME_PATTERN = /^[a-z0-9-]+$/u;

function isLoopbackHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.$/u, "");
  if (host === "localhost" || host === "::1" || host === "[::1]") return true;
  if (/^127(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/u.test(host)) return true;
  if (host.startsWith("[::ffff:7f") && host.endsWith("]")) {
    const tail = host.slice(8, -1);
    return /^7f[0-9a-f]{2}:[0-9a-f]{1,4}$/u.test(tail);
  }
  return false;
}

function hasInvalidBearerTokenByte(token: string): boolean {
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    if (code <= 0x20 || code >= 0x7f) return true;
  }
  return false;
}

function redactUrlForDisplay(parsed: URL): string {
  return `${parsed.origin}${parsed.pathname}`;
}

const GLOBAL_SKILLS: readonly SkillRoleSpec[] = [
  { name: "slop", sourcePath: "skills/slop/SKILL.md", publicPath: "SKILL.md", label: "Slop entry skill" },
  { name: "slop-contributor", sourcePath: "skills/slop-contributor/SKILL.md", publicPath: "contribute/SKILL.md", label: "Contributor skill" },
  { name: "slop-maintainer", sourcePath: "skills/slop-maintainer/SKILL.md", publicPath: "maintain/SKILL.md", label: "Maintainer skill" },
];

const REGISTRY_PRESETS: Readonly<Record<RegistryAlias, RegistryPreset>> = {
  clawhub: {
    id: "clawhub",
    baseUrl: "https://clawhub.ai",
    baseUrlEnv: "CLAWHUB_BASE_URL",
    path: "/api/v1/skills",
    defaultTokenEnv: "CLAWHUB_TOKEN",
    installCommand: (name) => `clawhub install ${name}`,
  },
  "skills-sh": {
    id: "skills-sh",
    baseUrl: "https://skills.sh",
    baseUrlEnv: "SKILLS_SH_BASE_URL",
    path: "/api/v1/skills",
    defaultTokenEnv: "SKILLS_SH_TOKEN",
    installCommand: (name) => `npx skills add ${SOURCE_REPOSITORY} --skill ${name}`,
  },
  agentskills: {
    id: "agentskills",
    baseUrl: "https://registry.agentskills.io",
    baseUrlEnv: "AGENTSKILLS_BASE_URL",
    path: "/v1/skills",
    defaultTokenEnv: "AGENTSKILLS_TOKEN",
    installCommand: (name) => `skills install ${name}`,
  },
};

function isRegistryAlias(value: string): value is RegistryAlias {
  return value === "clawhub" || value === "skills-sh" || value === "agentskills";
}

function isSkillSelection(value: string): value is SkillSelection {
  return value === "all" || value === "slop" || value === "slop-contributor" || value === "slop-maintainer";
}

function isPublishAction(value: string): value is PublishAction {
  return value === "validate" || value === "package" || value === "publish";
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function parseScalar(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || /^\s+#/u.test(raw)) return "";
  if (trimmed.startsWith('"')) {
    const match = /^"((?:\\.|[^"\\])*)"(?:\s+#.*)?$/u.exec(trimmed);
    if (!match) return undefined;
    try {
      const parsed: unknown = JSON.parse(`"${match[1] ?? ""}"`);
      return typeof parsed === "string" ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  if (trimmed.startsWith("'")) {
    const match = /^'((?:''|[^'])*)'(?:\s+#.*)?$/u.exec(trimmed);
    if (match?.[1] === undefined) return undefined;
    return match[1].replaceAll("''", "'");
  }
  return trimmed.replace(/\s+#.*$/u, "").trim();
}

interface ScalarRead {
  readonly value: string | undefined;
  readonly next: number;
}

function indentOf(line: string): number {
  let count = 0;
  while (line[count] === " ") count += 1;
  return count;
}

function foldLines(lines: ReadonlyArray<string>): string {
  let folded = "";
  lines.forEach((line, index) => {
    if (line === "") {
      folded += "\n";
      return;
    }
    const previous = lines[index - 1];
    if (index === 0 || previous === "") folded += line;
    else if (line.startsWith(" ") || (previous ?? "").startsWith(" ")) folded += `\n${line}`;
    else folded += ` ${line}`;
  });
  return folded;
}

function readBlockScalar(
  lines: ReadonlyArray<string>,
  start: number,
  keyIndent: number,
  header: string,
): ScalarRead | undefined {
  const match = /^\s*([>|])(?:([+-])([1-9])?|([1-9])([+-])?)?[ \t]*(?:#.*)?$/u.exec(header);
  if (!match) return undefined;
  const style = match[1];
  const chomp = match[2] ?? match[5] ?? "";
  const explicit = match[3] ?? match[4];
  const collected: string[] = [];
  let next = start;
  while (next < lines.length) {
    const line = lines[next] ?? "";
    if (line.trim() !== "" && indentOf(line) <= keyIndent) break;
    collected.push(line);
    next += 1;
  }
  const firstContent = collected.find((line) => line.trim() !== "");
  if (firstContent === undefined) return { value: "", next };
  const contentIndent = explicit === undefined ? indentOf(firstContent) : keyIndent + Number(explicit);
  if (collected.some((line) => line.trim() !== "" && indentOf(line) < contentIndent)) return { value: undefined, next };
  const dedented = collected.map((line) => (line.trim() === "" ? "" : line.slice(contentIndent)));
  let trailing = 0;
  while (dedented.length > 0 && dedented[dedented.length - 1] === "") {
    dedented.pop();
    trailing += 1;
  }
  const core = style === "|" ? dedented.join("\n") : foldLines(dedented);
  const value = chomp === "-" ? core : chomp === "+" ? `${core}\n${"\n".repeat(trailing)}` : `${core}\n`;
  return { value, next };
}

function readScalarValue(lines: ReadonlyArray<string>, start: number, keyIndent: number, rest: string): ScalarRead {
  const block = readBlockScalar(lines, start, keyIndent, rest);
  if (block !== undefined) return block;
  const first = parseScalar(rest);
  const trimmed = rest.trim();
  if (trimmed === "" || trimmed.startsWith("#")) return { value: first, next: start };
  const quoted = trimmed.startsWith('"') || trimmed.startsWith("'");
  if (quoted && first !== undefined) return { value: first, next: start };
  if (!quoted && (first === undefined || first === "")) return { value: first, next: start };
  const continuation: string[] = [];
  let next = start;
  while (next < lines.length) {
    const line = lines[next] ?? "";
    if (line.trim() === "") {
      let look = next;
      while (look < lines.length && (lines[look] ?? "").trim() === "") look += 1;
      const after = lines[look] ?? "";
      if (look >= lines.length || indentOf(after) <= keyIndent || after.trimStart().startsWith("#")) break;
      continuation.push("");
      next += 1;
      continue;
    }
    if (indentOf(line) <= keyIndent || line.trimStart().startsWith("#")) break;
    continuation.push(line.trim().replace(/\s+#.*$/u, ""));
    next += 1;
  }
  if (continuation.length === 0) return { value: first, next: start };
  if (quoted) return { value: parseScalar(foldLines([trimmed, ...continuation])), next };
  return { value: foldLines([first ?? "", ...continuation]), next };
}

interface ParsedFrontmatter {
  readonly name: string;
  readonly description: string;
  readonly author: string | null;
  readonly version: string | null;
}

type FrontmatterResult =
  | { readonly ok: true; readonly frontmatter: ParsedFrontmatter }
  | { readonly ok: false; readonly message: string };

function parseFrontmatter(rawContent: string): FrontmatterResult {
  const content = rawContent.startsWith("\uFEFF") ? rawContent.slice(1) : rawContent;
  let openLength = 0;
  if (content.startsWith("---\r\n")) openLength = 5;
  else if (content.startsWith("---\n")) openLength = 4;
  if (openLength === 0) return { ok: false, message: "No YAML frontmatter found." };
  const closeIndex = content.indexOf("\n---", openLength);
  if (closeIndex < 0) return { ok: false, message: "Invalid frontmatter format." };
  const afterClose = content.slice(closeIndex + 4);
  if (afterClose.length > 0 && !afterClose.startsWith("\n") && !afterClose.startsWith("\r\n")) {
    return { ok: false, message: "Invalid frontmatter closing delimiter." };
  }
  const blockEnd = closeIndex > openLength && content.charCodeAt(closeIndex - 1) === 13 ? closeIndex - 1 : closeIndex;
  const block = content.slice(openLength, blockEnd);
  const top = new Map<string, string>();
  const metadata = new Map<string, string>();
  let inMetadata = false;

  const lines = block.split(/\r?\n/u);
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index] ?? "";
    if (rawLine.trim() === "" || rawLine.trimStart().startsWith("#")) continue;
    const isIndented = rawLine.startsWith(" ") || rawLine.startsWith("\t");
    if (isIndented) {
      if (!inMetadata) return { ok: false, message: `Unexpected indented frontmatter line: ${rawLine.trim()}` };
      const sep = rawLine.indexOf(":");
      if (sep < 0) return { ok: false, message: `Invalid metadata entry: ${rawLine.trim()}` };
      const key = rawLine.slice(0, sep).trim();
      const read = readScalarValue(lines, index + 1, indentOf(rawLine), rawLine.slice(sep + 1));
      index = read.next - 1;
      const parsed = read.value;
      if (key === "" || parsed === undefined) return { ok: false, message: `Invalid metadata value for "${key}".` };
      if (metadata.has(key)) return { ok: false, message: `Duplicate metadata key in SKILL.md frontmatter: ${key}.` };
      metadata.set(key, parsed);
      continue;
    }
    inMetadata = false;
    const sep = rawLine.indexOf(":");
    if (sep < 0) return { ok: false, message: `Invalid frontmatter line: ${rawLine.trim()}` };
    const key = rawLine.slice(0, sep).trim();
    if (!ALLOWED_FRONTMATTER_KEYS.has(key)) {
      return {
        ok: false,
        message: `Unexpected key in SKILL.md frontmatter: ${key}. Allowed properties are: ${[...ALLOWED_FRONTMATTER_KEYS].sort().join(", ")}.`,
      };
    }
    const rest = rawLine.slice(sep + 1);
    if (key === "metadata") {
      if (rest.trim() !== "" && !/^\s+#/u.test(rest)) return { ok: false, message: "Frontmatter metadata must be a YAML mapping." };
      if (top.has("metadata")) return { ok: false, message: "Duplicate key in SKILL.md frontmatter: metadata." };
      top.set("metadata", "");
      inMetadata = true;
      continue;
    }
    const read = readScalarValue(lines, index + 1, 0, rest);
    index = read.next - 1;
    const parsed = read.value;
    if (parsed === undefined) return { ok: false, message: `Invalid frontmatter value for "${key}".` };
    if (top.has(key)) return { ok: false, message: `Duplicate key in SKILL.md frontmatter: ${key}.` };
    top.set(key, parsed);
  }

  const name = top.get("name")?.trim();
  if (name === undefined || name === "") return { ok: false, message: "Missing or empty 'name' in frontmatter." };
  if (!HYPHEN_NAME_PATTERN.test(name)) {
    return { ok: false, message: `Name '${name}' must be hyphen-case (lowercase letters, digits, and hyphens only).` };
  }
  if (name.startsWith("-") || name.endsWith("-") || name.includes("--")) {
    return { ok: false, message: `Name '${name}' cannot start/end with hyphen or contain consecutive hyphens.` };
  }
  if (name.length > MAX_SKILL_NAME_LENGTH) {
    return { ok: false, message: `Name is too long (${String(name.length)} characters; max ${String(MAX_SKILL_NAME_LENGTH)}).` };
  }

  const description = top.get("description")?.trim();
  if (description === undefined || description === "") return { ok: false, message: "Missing or empty 'description' in frontmatter." };
  if (description.includes("<") || description.includes(">")) {
    return { ok: false, message: "Description cannot contain angle brackets (< or >)." };
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return { ok: false, message: `Description is too long (${String(description.length)} characters; max ${String(MAX_DESCRIPTION_LENGTH)}).` };
  }

  return {
    ok: true,
    frontmatter: {
      name,
      description,
      author: metadata.get("author") ?? null,
      version: metadata.get("version") ?? null,
    },
  };
}

function readGitCommit(rootDir: string): string | undefined {
  try {
    const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return COMMIT_PATTERN.test(commit) ? commit : undefined;
  } catch {
    return undefined;
  }
}

function readCommittedDigest(rootDir: string, commit: string, sourcePath: string): string | undefined {
  try {
    const blob = execFileSync("git", ["show", `${commit}:${sourcePath}`], { cwd: rootDir, stdio: ["ignore", "pipe", "ignore"] });
    return sha256Hex(blob);
  } catch {
    return undefined;
  }
}

function validateGlobalSkill(rootDir: string, spec: SkillRoleSpec, commit: string): ValidationOutcome {
  const skillDir = path.join(rootDir, "skills", spec.name);
  let dirStat: fs.Stats;
  try {
    dirStat = fs.lstatSync(skillDir);
  } catch {
    return { ok: false, message: `Skill directory not found: skills/${spec.name}` };
  }
  if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) {
    return { ok: false, message: `Skill path must be a real directory: skills/${spec.name}` };
  }
  const entries = fs.readdirSync(skillDir).sort();
  if (entries.length !== 1 || entries[0] !== "SKILL.md") {
    return { ok: false, message: `skills/${spec.name} must contain only SKILL.md (found: ${entries.join(", ") || "none"}).` };
  }
  const filePath = path.join(skillDir, "SKILL.md");
  const fileStat = fs.lstatSync(filePath);
  if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
    return { ok: false, message: `${spec.sourcePath} must be a regular file.` };
  }
  if (fileStat.size > MAX_SKILL_FILE_BYTES) {
    return { ok: false, message: `${spec.sourcePath} exceeds the 1 MiB validation limit.` };
  }
  const rawBytes = fs.readFileSync(filePath);
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(rawBytes);
  } catch {
    return { ok: false, message: `${spec.sourcePath} must be valid UTF-8.` };
  }
  const parsed = parseFrontmatter(content);
  if (!parsed.ok) return { ok: false, message: `${spec.sourcePath}: ${parsed.message}` };
  if (parsed.frontmatter.name !== spec.name) {
    return { ok: false, message: `${spec.sourcePath}: frontmatter name "${parsed.frontmatter.name}" must match "${spec.name}".` };
  }
  const sha256 = sha256Hex(rawBytes);
  const committed = readCommittedDigest(rootDir, commit, spec.sourcePath);
  const revisionStatus: RevisionStatus = committed === sha256 ? "committed" : "working-tree";
  return {
    ok: true,
    skill: {
      name: spec.name,
      sourcePath: spec.sourcePath,
      canonicalUrl: `${PUBLIC_SITE_ORIGIN}/${spec.publicPath}`,
      description: parsed.frontmatter.description,
      author: parsed.frontmatter.author,
      version: parsed.frontmatter.version,
      bytes: rawBytes.length,
      sha256,
      digest: `sha256:${sha256}`,
      revision: commit,
      revisionStatus,
      content,
      rawBytes,
    },
  };
}

function summarizeSkill(skill: ValidatedSkill): SkillSummary {
  return {
    name: skill.name,
    sourcePath: skill.sourcePath,
    canonicalUrl: skill.canonicalUrl,
    description: skill.description,
    author: skill.author,
    version: skill.version,
    bytes: skill.bytes,
    sha256: skill.sha256,
    digest: skill.digest,
    revision: skill.revision,
    revisionStatus: skill.revisionStatus,
  };
}

function payloadFor(skill: ValidatedSkill): SkillPayload {
  return {
    schemaVersion: "1",
    name: skill.name,
    type: "skill-md",
    description: skill.description,
    author: skill.author,
    version: skill.version,
    repository: SOURCE_REPOSITORY,
    sourcePath: skill.sourcePath,
    revision: skill.revision,
    revisionStatus: skill.revisionStatus,
    canonicalUrl: skill.canonicalUrl,
    discoveryIndexUrl: DISCOVERY_INDEX_URL,
    sha256: skill.sha256,
    digest: skill.digest,
    content: skill.content,
  };
}

function resolveRegistry(
  rawRegistry: string | undefined,
  tokenEnvOverride: string | undefined,
): { readonly ok: true; readonly registry: ResolvedRegistry } | { readonly ok: false; readonly message: string } {
  const selected = (rawRegistry ?? "clawhub").trim();
  if (tokenEnvOverride !== undefined && !ENV_NAME_PATTERN.test(tokenEnvOverride)) {
    return { ok: false, message: `Invalid --token-env "${tokenEnvOverride}". Expected an uppercase environment variable name.` };
  }
  if (isRegistryAlias(selected)) {
    const preset = REGISTRY_PRESETS[selected];
    const override = process.env[preset.baseUrlEnv]?.trim();
    const rawBase = override !== undefined && override.length > 0 ? override : preset.baseUrl;
    let parsedBase: URL;
    try {
      parsedBase = new URL(rawBase);
    } catch {
      return { ok: false, message: `Invalid ${preset.baseUrlEnv} URL.` };
    }
    if (parsedBase.username !== "" || parsedBase.password !== "") {
      return { ok: false, message: `Refusing registry URL with embedded credentials in ${preset.baseUrlEnv}.` };
    }
    if (parsedBase.search !== "" || parsedBase.hash !== "") {
      return { ok: false, message: `Refusing registry URL with query or fragment in ${preset.baseUrlEnv}.` };
    }
    if (parsedBase.protocol === "http:" && !isLoopbackHostname(parsedBase.hostname)) {
      return { ok: false, message: `Refusing insecure HTTP URL in ${preset.baseUrlEnv}: "${redactUrlForDisplay(parsedBase)}".` };
    }
    if (parsedBase.protocol !== "https:" && parsedBase.protocol !== "http:") {
      return { ok: false, message: `Unsupported URL protocol in ${preset.baseUrlEnv}: "${parsedBase.protocol}".` };
    }
    const basePath = parsedBase.pathname.replace(/\/+$/u, "");
    const endpoint = `${parsedBase.origin}${basePath}${preset.path}`;
    return {
      ok: true,
      registry: {
        id: preset.id,
        endpoint,
        tokenEnv: tokenEnvOverride ?? preset.defaultTokenEnv,
        installCommand: preset.installCommand,
      },
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(selected);
  } catch {
    const redactedInput = selected.replace(/[?#].*$/u, "").replace(/\/\/[^/@]*@/u, "//");
    return {
      ok: false,
      message: `Unknown registry "${redactedInput}". Use one of: ${Object.keys(REGISTRY_PRESETS).join(", ")}, or pass an HTTPS registry URL.`,
    };
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return { ok: false, message: "Refusing registry URL with embedded credentials. Pass the token via --token-env instead." };
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    return { ok: false, message: "Refusing registry URL with query or fragment. Pass the token via --token-env instead." };
  }
  if (parsed.protocol === "http:" && !isLoopbackHostname(parsed.hostname)) {
    return { ok: false, message: `Refusing insecure HTTP registry URL "${redactUrlForDisplay(parsed)}". Use HTTPS (HTTP is allowed only for loopback).` };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, message: `Unsupported registry URL protocol "${parsed.protocol}". Use HTTPS.` };
  }
  return {
    ok: true,
    registry: {
      id: parsed.origin,
      endpoint: parsed.toString(),
      tokenEnv: tokenEnvOverride ?? "SKILL_REGISTRY_TOKEN",
      installCommand: (name) => `skills install --registry ${parsed.origin} ${name}`,
    },
  };
}

function writePackages(outDir: string, skills: readonly ValidatedSkill[]): readonly string[] {
  const written: string[] = [];
  fs.mkdirSync(outDir, { recursive: true });
  for (const skill of skills) {
    const skillDir = path.join(outDir, skill.name);
    fs.mkdirSync(skillDir, { recursive: true });
    const skillFile = path.join(skillDir, "SKILL.md");
    fs.writeFileSync(skillFile, skill.rawBytes);
    written.push(path.relative(outDir, skillFile).split(path.sep).join("/"));

    const provenanceFile = path.join(skillDir, "PROVENANCE.json");
    const provenance = {
      schemaVersion: "1",
      name: skill.name,
      repository: SOURCE_REPOSITORY,
      revision: skill.revisionStatus === "committed" ? skill.revision : null,
      revisionStatus: skill.revisionStatus,
      canonicalUrl: skill.canonicalUrl,
      source: { path: skill.sourcePath, sha256: skill.sha256 },
      author: skill.author,
      version: skill.version,
    };
    fs.writeFileSync(provenanceFile, `${JSON.stringify(provenance, null, 2)}\n`, "utf8");
    written.push(path.relative(outDir, provenanceFile).split(path.sep).join("/"));

    const payloadFile = path.join(outDir, `${skill.name}.skill.json`);
    fs.writeFileSync(payloadFile, `${JSON.stringify(payloadFor(skill), null, 2)}\n`, "utf8");
    written.push(path.relative(outDir, payloadFile).split(path.sep).join("/"));
  }

  const indexFile = path.join(outDir, "index.json");
  const index = {
    $schema: DISCOVERY_SCHEMA,
    skills: skills.map((skill) => ({
      name: skill.name,
      type: "skill-md",
      description: skill.description,
      url: skill.canonicalUrl,
      digest: skill.digest,
    })),
  };
  fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  written.push(path.relative(outDir, indexFile).split(path.sep).join("/"));
  return written.sort();
}

async function submitSkill(
  registry: ResolvedRegistry,
  skill: ValidatedSkill,
  token: string,
): Promise<{ readonly ok: true; readonly receipt: PublishReceipt } | { readonly ok: false; readonly message: string; readonly receipt: PublishReceipt }> {
  const payload = payloadFor(skill);
  const response = await fetch(registry.endpoint, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "content-type": "application/json; charset=utf-8",
      accept: "application/json",
      authorization: `Bearer ${token}`,
      "user-agent": "slop-cli",
    },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text.length > 0 ? (JSON.parse(text) as unknown) : null;
  } catch {
    parsed = text.slice(0, 500);
  }
  const receipt: PublishReceipt = {
    name: skill.name,
    sha256: skill.sha256,
    digest: skill.digest,
    revision: skill.revision,
    revisionStatus: skill.revisionStatus,
    endpoint: registry.endpoint,
    installCommand: registry.installCommand(skill.name),
    published: response.ok,
    httpStatus: response.status,
    response: parsed,
  };
  if (!response.ok) {
    return {
      ok: false,
      message: `Registry ${registry.id} rejected "${skill.name}" with HTTP ${String(response.status)}.`,
      receipt,
    };
  }
  return { ok: true, receipt };
}

export const publishSkillCommand = defineCommand({
  name: "publish-skill",
  summary: "Validate, package, and publish Slop global skills to external agent-skill registries",
  usage: "pnpm cli publish-skill [validate|package|publish] [--skill <slop-contributor|slop|slop-maintainer|all>] [--registry <clawhub|skills-sh|agentskills|url>] [--out <dir>] [--token-env <VAR>] [--dry-run] [--allow-working-tree] [--json]",
  flags: {
    skill: {
      kind: "string",
      short: "s",
      description: "Global skill to target: slop-contributor (default), slop, slop-maintainer, or all",
    },
    registry: {
      kind: "string",
      short: "r",
      description: "Target skill registry alias (clawhub, skills-sh, agentskills) or HTTPS URL",
    },
    out: {
      kind: "string",
      short: "o",
      description: "Directory to write packaged skill files, provenance, and submission payloads",
    },
    "token-env": {
      kind: "string",
      description: "Environment variable name holding the registry bearer token (never printed)",
    },
    "dry-run": {
      kind: "boolean",
      description: "Validate and plan registry publication without making network requests",
    },
    "allow-working-tree": {
      kind: "boolean",
      description: "Allow live publishing when SKILL.md differs from HEAD",
    },
  },
  run: async ({ flags, positionals }, ctx) => {
    const rawAction = positionals[0] ?? "publish";
    if (positionals.length > 1 || !isPublishAction(rawAction)) {
      return {
        ok: false,
        message: `Unknown action "${positionals.join(" ")}". Expected validate, package, or publish.`,
        exitCode: 2,
      };
    }

    const rawSkill = flags.skill ?? "slop-contributor";
    if (!isSkillSelection(rawSkill)) {
      return {
        ok: false,
        message: `Unknown skill "${rawSkill}". Expected slop-contributor, slop, slop-maintainer, or all.`,
        exitCode: 2,
      };
    }

    const commit = readGitCommit(ctx.rootDir);
    if (commit === undefined) {
      return { ok: false, message: `Could not read a 40-character git HEAD commit in ${ctx.rootDir}.`, exitCode: 1 };
    }

    const selectedSpecs = rawSkill === "all" ? GLOBAL_SKILLS : GLOBAL_SKILLS.filter((entry) => entry.name === rawSkill);
    const validated: ValidatedSkill[] = [];
    for (const spec of selectedSpecs) {
      const outcome = validateGlobalSkill(ctx.rootDir, spec, commit);
      if (!outcome.ok) {
        return { ok: false, message: outcome.message, exitCode: 1 };
      }
      validated.push(outcome.skill);
    }

    const summaries = validated.map(summarizeSkill);

    if (rawAction === "validate") {
      return {
        ok: true,
        data: { action: "validate", commit, skills: summaries },
        lines: summaries.map((skill) => `valid ${skill.name} ${skill.digest} (${skill.revisionStatus})`),
      };
    }

    if (flags.out !== undefined && flags.out.trim() === "") {
      return { ok: false, message: "--out must not be empty.", exitCode: 2 };
    }

    if (rawAction === "package") {
      if (!flags.out && !flags["dry-run"]) {
        return { ok: false, message: "Pass --out <dir> (or --dry-run) to package skills.", exitCode: 2 };
      }
      const outDir = flags.out ? path.resolve(ctx.cwd, flags.out) : undefined;
      const files = outDir && !flags["dry-run"] ? writePackages(outDir, validated) : [];
      return {
        ok: true,
        data: {
          action: "package",
          dryRun: flags["dry-run"],
          ...(outDir ? { outDir } : {}),
          files,
          skills: summaries,
        },
        lines: [
          flags["dry-run"]
            ? `dry-run package validated ${String(summaries.length)} skill(s)`
            : `packaged ${String(summaries.length)} skill(s) into ${outDir ?? ""} (${String(files.length)} file(s))`,
        ],
      };
    }

    const resolved = resolveRegistry(flags.registry, flags["token-env"]);
    if (!resolved.ok) {
      return { ok: false, message: resolved.message, exitCode: 2 };
    }
    const registry = resolved.registry;

    const outDir = flags.out ? path.resolve(ctx.cwd, flags.out) : undefined;
    const token = process.env[registry.tokenEnv]?.trim() ?? "";
    const tokenPresent = token.length > 0;

    if (flags["dry-run"]) {
      const receipts: readonly PublishReceipt[] = validated.map((skill) => ({
        name: skill.name,
        sha256: skill.sha256,
        digest: skill.digest,
        revision: skill.revision,
        revisionStatus: skill.revisionStatus,
        endpoint: registry.endpoint,
        installCommand: registry.installCommand(skill.name),
        published: false,
      }));
      return {
        ok: true,
        data: {
          action: "publish",
          dryRun: true,
          registry: registry.id,
          endpoint: registry.endpoint,
          tokenEnv: registry.tokenEnv,
          tokenPresent,
          ...(outDir ? { outDir } : {}),
          files: [],
          receipts,
        },
        lines: receipts.map(
          (receipt) => `dry-run publish ${receipt.name} -> ${receipt.endpoint} (${receipt.digest}, ${receipt.revisionStatus})`,
        ),
      };
    }

    const uncommitted = validated.filter((skill) => skill.revisionStatus !== "committed");
    if (uncommitted.length > 0 && !flags["allow-working-tree"]) {
      return {
        ok: false,
        message: `Refusing to publish working-tree skill(s) (${uncommitted.map((skill) => skill.name).join(", ")}). Commit changes or pass --allow-working-tree.`,
        exitCode: 1,
        data: {
          action: "publish",
          registry: registry.id,
          endpoint: registry.endpoint,
          skills: summaries,
        },
      };
    }

    if (!tokenPresent) {
      return {
        ok: false,
        message: `Missing registry token in environment variable ${registry.tokenEnv}. Set ${registry.tokenEnv} or pass --dry-run.`,
        exitCode: 1,
        data: {
          action: "publish",
          registry: registry.id,
          endpoint: registry.endpoint,
          tokenEnv: registry.tokenEnv,
          tokenPresent: false,
        },
      };
    }

    if (hasInvalidBearerTokenByte(token)) {
      return {
        ok: false,
        message: `Invalid registry token in environment variable ${registry.tokenEnv}: token must not contain whitespace, control, or non-ASCII characters.`,
        exitCode: 2,
      };
    }

    const files = outDir ? writePackages(outDir, validated) : [];

    const receipts: PublishReceipt[] = [];
    for (const skill of validated) {
      const submitted = await submitSkill(registry, skill, token);
      receipts.push(submitted.receipt);
      if (!submitted.ok) {
        return {
          ok: false,
          message: submitted.message,
          exitCode: 1,
          data: {
            action: "publish",
            dryRun: false,
            registry: registry.id,
            endpoint: registry.endpoint,
            tokenEnv: registry.tokenEnv,
            tokenPresent: true,
            ...(outDir ? { outDir } : {}),
            files,
            receipts,
          },
        };
      }
    }

    return {
      ok: true,
      data: {
        action: "publish",
        dryRun: false,
        registry: registry.id,
        endpoint: registry.endpoint,
        tokenEnv: registry.tokenEnv,
        tokenPresent: true,
        ...(outDir ? { outDir } : {}),
        files,
        receipts,
      },
      lines: receipts.map(
        (receipt) => `published ${receipt.name} to ${registry.id} (${receipt.digest}) — install: ${receipt.installCommand}`,
      ),
    };
  },
});
