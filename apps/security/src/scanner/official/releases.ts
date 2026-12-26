// spec/security/admission.md, "A compiled file identical to an official release is not an unread file"
import { crc32, inflateRawSync } from "node:zlib";
import { sha256Of } from "@repo/platform/git/bytes";
import { decodeText } from "../inspect/includes.ts";
import type { ScanInputFile } from "../inspect/model.ts";

export const MIN_STARS = 2500;
export const MIN_PROJECT_DAYS = 730;
export const MIN_RELEASE_DAYS = 14;
export const MAX_ASSET_BYTES = 200 * 1024 * 1024;

const DAY_MS = 86_400_000;
const MAX_ENTRIES = 65_535;
const REPOSITORY = /github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})/gu;
const ZIP_ASSET = /\.(?:apk|aar|jar|zip|whl|nupkg)$/iu;

export interface Wanted {
  readonly name: string;
  readonly sha256: string;
  readonly bytes: number;
}

export interface UpstreamRepository {
  readonly fullName: string;
  readonly owner: string;
  readonly fork: boolean;
  readonly stars: number;
  readonly createdAt: string;
}

export interface ReleaseAsset {
  readonly name: string;
  readonly size: number;
  readonly digest: string | null;
  readonly updatedAt: string;
}

/** @throws {never} */
function daysBefore(instant: string, now: number): number {
  const at = Date.parse(instant);
  return Number.isFinite(at) ? (now - at) / DAY_MS : -1;
}

/** @throws {never} */
export function mentionedRepositories(files: ReadonlyArray<ScanInputFile>, wanted: ReadonlyArray<Wanted>): string[] {
  const names = wanted.map((file) => file.name);
  const scores = new Map<string, { readonly name: string; readonly near: number; readonly count: number }>();
  for (const file of files) {
    if (file.templateInput === true || file.bytes.byteLength > 2 * 1024 * 1024) continue;
    const text = decodeText(file.bytes);
    if (text === null) continue;
    const near = names.some((name) => text.includes(name.replace(/\.[^.]+$/u, ""))) ? 1 : 0;
    const seen = new Map<string, string>();
    for (const match of text.matchAll(REPOSITORY)) {
      const name = `${match[1] ?? ""}/${(match[2] ?? "").replace(/(?:\.git|\.)$/u, "")}`;
      seen.set(name.toLowerCase(), name);
    }
    for (const [key, name] of seen) {
      const earlier = scores.get(key);
      scores.set(key, { name: earlier?.name ?? name, near: (earlier?.near ?? 0) + near, count: (earlier?.count ?? 0) + 1 });
    }
  }
  return [...scores.values()].sort((a, b) => b.near - a.near || b.count - a.count || (a.name < b.name ? -1 : 1)).map((entry) => entry.name);
}

/** @throws {never} */
export function establishedProject(upstream: UpstreamRepository, now: number): boolean {
  return !upstream.fork && upstream.stars >= MIN_STARS && daysBefore(upstream.createdAt, now) >= MIN_PROJECT_DAYS;
}

/** @throws {never} */
export function anotherOwner(upstream: UpstreamRepository, repository: string): boolean {
  return upstream.owner.toLowerCase() !== (repository.split("/")[0] ?? "").toLowerCase();
}

/** @throws {never} */
export function settledSince(instant: string, now: number): boolean {
  return daysBefore(instant, now) >= MIN_RELEASE_DAYS;
}

/** @throws {never} */
export function archiveAsset(asset: ReleaseAsset): boolean {
  return ZIP_ASSET.test(asset.name) && asset.size > 0 && asset.size <= MAX_ASSET_BYTES;
}

/** @throws {never} */
export function copiesInArchive(bytes: Uint8Array, wanted: ReadonlyArray<Wanted>): Wanted[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && end >= bytes.length - 22 - 65_535 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) return [];
  let entries = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (entries === 0xffff || at === 0xffffffff || view.getUint32(end + 12, true) === 0xffffffff) {
    const locator = end - 20;
    if (locator < 0 || view.getUint32(locator, true) !== 0x07064b50) return [];
    const zip64End = Number(view.getBigUint64(locator + 8, true));
    if (zip64End + 56 > bytes.length || view.getUint32(zip64End, true) !== 0x06064b50) return [];
    entries = Number(view.getBigUint64(zip64End + 32, true));
    at = Number(view.getBigUint64(zip64End + 48, true));
  }
  entries = Math.min(entries, MAX_ENTRIES);
  const found: Wanted[] = [];
  for (let index = 0; index < entries; index += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true);
    const checksum = view.getUint32(at + 16, true);
    let packed = view.getUint32(at + 20, true);
    let size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    let local = view.getUint32(at + 42, true);
    const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (packed === 0xffffffff || size === 0xffffffff || local === 0xffffffff) {
      let extra = at + 46 + nameLength;
      const extraEnd = Math.min(extra + extraLength, bytes.length);
      while (extra + 4 <= extraEnd) {
        const fieldLength = view.getUint16(extra + 2, true);
        if (view.getUint16(extra, true) === 0x0001) {
          let value = extra + 4;
          const read = () => {
            const next = value + 8 <= extraEnd ? Number(view.getBigUint64(value, true)) : -1;
            value += 8;
            return next;
          };
          if (size === 0xffffffff) size = read();
          if (packed === 0xffffffff) packed = read();
          if (local === 0xffffffff) local = read();
        }
        extra += 4 + fieldLength;
      }
    }
    at += 46 + nameLength + extraLength + view.getUint16(at + 32, true);
    const name = path.slice(path.lastIndexOf("/") + 1);
    const candidates = wanted.filter((file) => file.name === name && file.bytes === size);
    if (candidates.length === 0 || (method !== 0 && method !== 8) || local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const content = entryContent(bytes.subarray(start, start + packed), method, size);
    if (content === undefined || crc32(content) !== checksum) continue;
    const digest = sha256Of(content);
    for (const file of candidates) if (file.sha256 === digest && !found.includes(file)) found.push(file);
  }
  return found;
}

/** @throws {never} */
function entryContent(packed: Uint8Array, method: number, size: number): Uint8Array | undefined {
  if (method === 0) return packed.byteLength === size ? packed : undefined;
  try {
    const content = inflateRawSync(packed, { maxOutputLength: size });
    return content.byteLength === size ? content : undefined;
  } catch {
    return undefined;
  }
}
