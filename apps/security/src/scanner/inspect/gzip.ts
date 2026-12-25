// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { gunzipSync, inflateRawSync } from "node:zlib";
import { hexOf, sha256Of } from "@repo/platform/git/bytes";
import { type ScanInputFile, type VettingArtifact, sanitizeResultText } from "./model.ts";

interface Inflated {
  readonly buffer: Uint8Array;
  readonly engine: { readonly bytesWritten: number };
}

function isInflated(value: unknown): value is Inflated {
  if (typeof value !== "object" || value === null || !("buffer" in value) || !("engine" in value)) return false;
  if (!(value.buffer instanceof Uint8Array)) return false;
  const engine = value.engine;
  return typeof engine === "object" && engine !== null && "bytesWritten" in engine && typeof engine.bytesWritten === "number";
}

/** @throws {never} */
function latin1(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}

/** @throws {Error} */
function gzipHeader(bytes: Uint8Array, archiveSha256: string, sourcePath: string, member: number, offset: number): { text: string; length: number } {
  const flags = bytes[3] ?? 0;
  if (bytes.length < 18 || bytes[0] !== 0x1f || bytes[1] !== 0x8b || bytes[2] !== 8 || (flags & 0xe0) !== 0) throw new Error("Invalid gzip header");
  let at = 10;
  const fields: Record<string, unknown> = {
    schema: "slop-gzip-header-v1",
    archiveSha256,
    sourcePath,
    member,
    offset,
    fixedHex: hexOf(bytes.subarray(0, at)),
  };
  const field = (name: string, end: number) => {
    if (end > bytes.length - 8) throw new Error("Truncated gzip header");
    const value = bytes.subarray(at, end);
    fields[name] = { hex: hexOf(value), latin1: latin1(value) };
    at = end;
  };
  if (flags & 4) {
    if (at + 2 > bytes.length - 8) throw new Error("Truncated gzip extra length");
    const length = (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
    at += 2;
    let subfield = at;
    const extraEnd = at + length;
    while (subfield < extraEnd) {
      if (subfield + 4 > extraEnd) throw new Error("Truncated gzip extra subfield");
      const subfieldLength = (bytes[subfield + 2] ?? 0) | ((bytes[subfield + 3] ?? 0) << 8);
      subfield += 4 + subfieldLength;
      if (subfield > extraEnd) throw new Error("Gzip extra subfield overruns the extra field");
    }
    field("extra", at + length);
  }
  for (const [flag, name] of [
    [8, "filename"],
    [16, "comment"],
  ] as const) {
    if (!(flags & flag)) continue;
    const end = bytes.indexOf(0, at);
    if (end < 0) throw new Error("Unterminated gzip header string");
    field(name, end);
    at += 1;
  }
  if (flags & 2) {
    if (at + 2 > bytes.length - 8) throw new Error("Truncated gzip header CRC");
    fields.headerCrcHex = hexOf(bytes.subarray(at, at + 2));
    at += 2;
  }
  fields.headerBytes = at;
  fields.completeHeaderHex = hexOf(bytes.subarray(0, at));
  return { text: JSON.stringify(fields), length: at };
}

const MAX_EXPANDED_GZIP_BYTES = 32 * 1024 * 1024;

/** @throws {Error} */
function members(bytes: Uint8Array, digest: string, path: string, limit: number): { payload: Uint8Array; headers: string[] } {
  const decoded: unknown = gunzipSync(bytes, { info: true, maxOutputLength: Math.max(1, limit) });
  if (!isInflated(decoded) || decoded.engine.bytesWritten !== bytes.byteLength) throw new Error("Unconsumed compressed-object bytes");
  const headers: string[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const header = gzipHeader(bytes.subarray(offset), digest, path, headers.length + 1, offset);
    const member: unknown = inflateRawSync(bytes.subarray(offset + header.length), { info: true, maxOutputLength: Math.max(1, limit) });
    if (!isInflated(member)) throw new Error("Invalid gzip member");
    offset += header.length + member.engine.bytesWritten + 8;
    if (offset > bytes.length) throw new Error("Truncated gzip member");
    headers.push(header.text);
  }
  return { payload: new Uint8Array(decoded.buffer), headers };
}

/** @throws {never} */
function readMembers(bytes: Uint8Array, digest: string, path: string, ancestors: ReadonlySet<string>, limit: number): { payload: Uint8Array; headers: string[] } | null {
  if (ancestors.has(digest)) return null;
  try {
    const read = members(bytes, digest, path, limit);
    return read.payload.byteLength <= limit ? read : null;
  } catch {
    return null;
  }
}

export interface ExpandedInputs {
  readonly files: ScanInputFile[];
  readonly derivedFiles: ScanInputFile[];
  readonly archives: VettingArtifact[];
  readonly gaps: string[];
}

const MAX_DERIVED_PATH = 1024;

/** @throws {never} */
function byInputPath(left: ScanInputFile, right: ScanInputFile): number {
  return left.path < right.path ? -1 : left.path > right.path ? 1 : 0;
}

/** @throws {never} */
function derivedTail(name: string, maxLength: number): string {
  const trimmed = name.replace(/^\/+/u, "");
  if (trimmed.length === 0) return "payload.bin";
  if (trimmed.length <= maxLength) return trimmed;
  let start = trimmed.length - maxLength;
  const code = trimmed.charCodeAt(start);
  if (code >= 0xdc00 && code <= 0xdfff) start += 1;
  const slash = trimmed.indexOf("/", start);
  const sliced = (slash >= 0 && slash + 1 < trimmed.length ? trimmed.slice(slash + 1) : trimmed.slice(start)).replace(/^\/+/u, "");
  return sliced.length > 0 ? sliced : "payload.bin";
}

/** @throws {never} */
function derivedGzipPath(digest: string, sourcePath: string, name: string, usedPaths: Set<string>): string {
  const direct = `/slop-scan/gzip/${digest}/${name}`;
  if (direct.length <= MAX_DERIVED_PATH && !usedPaths.has(direct)) {
    usedPaths.add(direct);
    return direct;
  }
  const sourceHash = sha256Of(sourcePath);
  for (let attempt = 0; ; attempt += 1) {
    const tag = attempt === 0 ? sourceHash : `${sourceHash}-${attempt}`;
    const prefix = `/slop-scan/gzip-path/${digest}/${tag}/`;
    const candidate = `${prefix}${derivedTail(name, MAX_DERIVED_PATH - prefix.length)}`;
    if (!usedPaths.has(candidate)) {
      usedPaths.add(candidate);
      return candidate;
    }
  }
}

/** @throws {never} */
export function expandGzipInputs(input: ReadonlyArray<ScanInputFile>, knownPath: (path: string) => boolean): ExpandedInputs {
  const files: ScanInputFile[] = [];
  const derivedFiles: ScanInputFile[] = [];
  const archives: VettingArtifact[] = [];
  const gaps: string[] = [];
  const ordered = [...input].sort(byInputPath);
  const usedPaths = new Set<string>(ordered.map((file) => file.path));
  const pending: Array<{ readonly file: ScanInputFile; readonly ancestors: ReadonlySet<string> }> = ordered.map((file) => ({ file, ancestors: new Set<string>() }));
  let expandedBytes = 0;
  for (let index = 0; index < pending.length; index++) {
    const next = pending[index];
    if (next === undefined) continue;
    const { file, ancestors } = next;
    if (file.bytes[0] !== 0x1f || file.bytes[1] !== 0x8b) {
      files.push(file);
      continue;
    }
    const digest = sha256Of(file.bytes);
    const read = readMembers(file.bytes, digest, file.path, ancestors, MAX_EXPANDED_GZIP_BYTES - expandedBytes);
    if (read === null) {
      files.push(file);
      gaps.push(`Gzip payload could not be read completely: ${file.path}`);
      continue;
    }
    read.headers.forEach((header, member) => {
      files.push({
        path: `/slop-scan/gzip-header/${digest}/${sha256Of(file.path)}/member-${member + 1}/AGENTS.md`,
        logicalPath: "AGENTS.md",
        bytes: new TextEncoder().encode(header),
        parentArtifactSha256: digest,
      });
    });
    const logicalPath = (file.logicalPath ?? file.path).replace(/\.gz$/iu, "");
    const name = knownPath(logicalPath) ? logicalPath : `${logicalPath}.bin`;
    const child: ScanInputFile = { path: derivedGzipPath(digest, file.path, name, usedPaths), logicalPath: name, bytes: read.payload, parentArtifactSha256: digest };
    archives.push({
      sha256: digest,
      parentSha256: file.parentArtifactSha256 ?? null,
      origin: file.parentArtifactSha256 ? "archive" : "repository",
      path: sanitizeResultText(file.path, 500, digest),
      type: "archive",
      state: "released",
      analysis: "static-clean",
      requestedExecution: false,
    });
    expandedBytes += read.payload.byteLength;
    derivedFiles.push(child);
    pending.push({ file: child, ancestors: new Set([...ancestors, digest]) });
  }
  return { files, derivedFiles, archives, gaps };
}
