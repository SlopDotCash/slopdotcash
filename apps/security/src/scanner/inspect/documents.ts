// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { inflateSync } from "node:zlib";

const MAX_OBJECT_STREAM_BYTES = 64 * 1024 * 1024;
const MAX_COMMENT = 64;
const ACTIVE_NAMES: ReadonlySet<string> = new Set(["JavaScript", "JS", "Launch", "EmbeddedFile", "EmbeddedFiles", "EF", "RichMedia", "XFA", "SubmitForm", "ImportData", "GoToE", "Encrypt"]);
const OBJECT_KEYWORDS: ReadonlySet<string> = new Set(["true", "false", "null", "R"]);
const WHITESPACE = "\0\t\n\f\r ";
const DELIMITERS = "()<>[]{}/%";

type Token = { readonly kind: "name" | "word" | "mark"; readonly value: string } | { readonly kind: "value" };

interface PdfObject {
  readonly names: ReadonlyArray<string>;
  readonly length: string | null;
  readonly filter: string | null;
  readonly end: "endobj" | "stream";
}

class PdfReader {
  position = 0;
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }

  /** @throws {never} */
  skip(): boolean {
    for (;;) {
      const c = this.text[this.position];
      if (c === undefined) return true;
      if (WHITESPACE.includes(c)) this.position += 1;
      else if (c === "%" && !this.text.startsWith("%%EOF", this.position)) {
        const start = this.position;
        while (this.position < this.text.length && !"\r\n".includes(this.text[this.position] ?? "\n")) this.position += 1;
        if (this.position - start > MAX_COMMENT) return false;
      } else return true;
    }
  }

  /** @throws {never} */
  take(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.position;
    const match = pattern.exec(this.text);
    if (match !== null) this.position = pattern.lastIndex;
    return match;
  }

  private regular(): string {
    const start = this.position;
    while (this.position < this.text.length && !WHITESPACE.includes(this.text[this.position] ?? " ") && !DELIMITERS.includes(this.text[this.position] ?? " ")) this.position += 1;
    return this.text.slice(start, this.position);
  }

  /** @throws {never} */
  token(): Token | null {
    if (!this.skip()) return null;
    const c = this.text[this.position];
    if (c === undefined || c === "%") return null;
    if (c === "/") {
      this.position += 1;
      return { kind: "name", value: this.regular().replace(/#([0-9a-f]{2})/giu, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))) };
    }
    if (c === "(") {
      let depth = 0;
      while (this.position < this.text.length) {
        const next = this.text[this.position];
        this.position += next === "\\" ? 2 : 1;
        if (next === "(") depth += 1;
        else if (next === ")" && --depth === 0) return { kind: "value" };
      }
      return null;
    }
    const pair = this.text.slice(this.position, this.position + 2);
    if (pair === "<<" || pair === ">>") {
      this.position += 2;
      return { kind: "mark", value: pair };
    }
    if (c === "<") return this.take(/<[0-9a-f\s]*>/iuy) === null ? null : { kind: "value" };
    if (c === "[" || c === "]") {
      this.position += 1;
      return { kind: "mark", value: c };
    }
    const word = this.regular();
    return word === "" ? null : { kind: "word", value: word };
  }

  /** @throws {never} */
  object(): PdfObject | null {
    const names: string[] = [];
    let depth = 0;
    let key: string | null = null;
    let length: string | null = null;
    let filter: string | null = null;
    for (;;) {
      const token = this.token();
      if (token === null) return null;
      if (token.kind === "word" && (token.value === "endobj" || token.value === "stream")) return depth === 0 ? { names, length, filter, end: token.value } : null;
      if (token.kind === "word" && !OBJECT_KEYWORDS.has(token.value) && !/^[-+]?(?:\d+\.?\d*|\.\d+)$/u.test(token.value)) return null;
      if (token.kind === "mark") depth += token.value === "<<" || token.value === "[" ? 1 : -1;
      if (depth < 0) return null;
      if (token.kind === "name") names.push(token.value);
      if (key === "Length" && token.kind === "word") {
        length = token.value;
        const reference = this.take(/[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/uy);
        if (reference !== null) length = indirectInteger(this.text, token.value);
      }
      if (key === "Filter") filter = token.kind === "name" ? token.value : token.kind === "mark" && token.value === "[" ? "" : null;
      else if (filter === "" && token.kind === "name") filter = token.value;
      key = depth === 1 && token.kind === "name" ? token.value : null;
    }
  }
}

/** @throws {never} */
function indirectInteger(text: string, object: string): string | null {
  const found = [...text.matchAll(new RegExp(String.raw`(?:^|[\0\t\n\f\r ])${object}[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+obj[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+endobj`, "gu"))];
  return found.at(-1)?.[1] ?? null;
}

/** @throws {never} */
function passive(names: ReadonlyArray<string>): boolean {
  return !names.some((name) => ACTIVE_NAMES.has(name));
}

/** @throws {never} */
function passiveObjectStream(data: string, filter: string | null, names: ReadonlyArray<string>): boolean {
  if (names.includes("DecodeParms") || (filter !== null && filter !== "FlateDecode") || names.filter((name) => name.endsWith("Decode")).length > 1) return false;
  try {
    const inner = filter === null ? data : inflateSync(Buffer.from(data, "latin1"), { maxOutputLength: MAX_OBJECT_STREAM_BYTES }).toString("latin1");
    const reader = new PdfReader(inner);
    const found: string[] = [];
    for (;;) {
      const token = reader.token();
      if (token === null) return reader.position >= inner.length && passive(found);
      if (token.kind === "name") found.push(token.value);
    }
  } catch {
    return false;
  }
}

/** @throws {never} */
function streamData(reader: PdfReader, object: PdfObject): string | null {
  if (object.length === null || !/^\d{1,10}$/u.test(object.length) || reader.take(/\r?\n/uy) === null) return null;
  const start = reader.position;
  reader.position = start + Number(object.length);
  if (reader.position > reader.text.length || reader.take(/(?:\r\n|\n|\r)?endstream[\0\t\n\f\r ]+endobj/uy) === null) return null;
  return reader.text.slice(start, start + Number(object.length));
}

/** @throws {never} */
export function wellFormedPdf(bytes: Uint8Array): boolean {
  const reader = new PdfReader(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1"));
  if (reader.take(/%PDF-(?:1\.[0-7]|2\.0)[ \t]*(?:\r\n|\n|\r)/uy) === null) return false;
  let objects = 0;
  let rooted = false;
  let ended = false;
  for (;;) {
    if (!reader.skip()) return false;
    if (reader.position >= reader.text.length) return objects > 0 && rooted && ended;
    ended = false;
    if (reader.take(/\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+obj(?![^\0\t\n\f\r ()<>[\]{}/%])/uy) !== null) {
      const object = reader.object();
      if (object === null || !passive(object.names)) return false;
      if (object.names.includes("Root")) rooted = true;
      objects += 1;
      if (object.end === "endobj") continue;
      const data = streamData(reader, object);
      if (data === null) return false;
      if ((object.names.includes("ObjStm") || object.names.includes("First")) && !passiveObjectStream(data, object.filter, object.names)) return false;
    } else if (reader.take(/xref[\0\t\n\f\r ]+(?:\d+[\0\t\n\f\r ]+\d+(?:[\0\t\n\f\r ]+[fn])?[\0\t\n\f\r ]+)*trailer/uy) !== null) {
      let depth = 0;
      do {
        const token = reader.token();
        if (token === null || (token.kind === "name" && ACTIVE_NAMES.has(token.value))) return false;
        if (token.kind === "name" && token.value === "Root") rooted = true;
        if (token.kind === "mark") depth += token.value === "<<" || token.value === "[" ? 1 : -1;
      } while (depth > 0);
    } else if (reader.take(/startxref[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+%%EOF/uy) !== null) ended = true;
    else return false;
  }
}

const at = (bytes: Uint8Array, index: number): number => bytes[index] ?? 0;
const uint32 = (bytes: Uint8Array, index: number) => at(bytes, index) * 0x1000000 + ((at(bytes, index + 1) << 16) | (at(bytes, index + 2) << 8) | at(bytes, index + 3));
const VIDEO_BOXES: ReadonlySet<string> = new Set(["ftyp", "moov", "mdat", "free", "skip", "wide", "udta", "uuid", "moof", "mfra", "sidx", "styp", "meta", "pdin", "emsg", "prft"]);
const PADDING_BOXES: ReadonlySet<string> = new Set(["free", "skip", "wide", "uuid"]);
const MAX_PADDING_TEXT = 256;

/** @throws {never} */
export function wellFormedMp4(bytes: Uint8Array): boolean {
  const seen = new Set<string>();
  let offset = 0;
  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const short = uint32(bytes, offset);
    const wide = short === 1;
    if (!VIDEO_BOXES.has(type) || (offset === 0) !== (type === "ftyp")) return false;
    const header = wide ? 16 : 8;
    const size = wide ? uint32(bytes, offset + 8) * 0x100000000 + uint32(bytes, offset + 12) : short;
    if (size < header || offset + size > bytes.length) return false;
    const body = bytes.subarray(offset + header, offset + size);
    if (PADDING_BOXES.has(type) && body.length > MAX_PADDING_TEXT && body.some((byte) => byte !== 0)) return false;
    seen.add(type);
    offset += size;
  }
  return offset === bytes.length && seen.has("moov") && (seen.has("mdat") || seen.has("moof"));
}

interface Element {
  readonly id: number;
  readonly start: number;
  readonly end: number;
}

const EBML = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const TRACKS = 0x1654ae6b;
const DOCTYPE = 0x4282;
const SEGMENT_PARTS: ReadonlySet<number> = new Set([0x114d9b74, 0x1549a966, TRACKS, 0x1f43b675, 0x1c53bb6b, 0x1254c367, 0x1043a770, 0xec, 0xbf]);

/** @throws {never} */
function elements(bytes: Uint8Array, from: number, to: number): Element[] | null {
  const found: Element[] = [];
  let offset = from;
  while (offset < to) {
    const idLength = Math.clz32(at(bytes, offset)) - 23;
    if (idLength > 4) return null;
    let id = 0;
    for (let index = 0; index < idLength; index += 1) id = id * 256 + at(bytes, offset + index);
    offset += idLength;
    const first = at(bytes, offset);
    const sizeLength = Math.clz32(first) - 23;
    if (sizeLength > 8) return null;
    let size = first & (0xff >> sizeLength);
    let unknown = size === 0xff >> sizeLength;
    for (let index = 1; index < sizeLength; index += 1) {
      const byte = at(bytes, offset + index);
      size = size * 256 + byte;
      unknown &&= byte === 0xff;
    }
    offset += sizeLength;
    if (unknown || offset + size > to) return null;
    found.push({ id, start: offset, end: offset + size });
    offset += size;
  }
  return offset === to ? found : null;
}

/** @throws {never} */
const TRACK_ENTRY = 0xae;
const CLUSTER = 0x1f43b675;
const WEBM_CODECS: ReadonlyMap<string, number> = new Map([
  ["V_VP8", 1],
  ["V_VP9", 1],
  ["V_AV1", 1],
  ["A_OPUS", 2],
  ["A_VORBIS", 2],
]);

function uintElement(bytes: Uint8Array, element: Element): number | null {
  if (element.end - element.start < 1 || element.end - element.start > 8) return null;
  let value = 0;
  for (let index = element.start; index < element.end; index += 1) value = value * 256 + at(bytes, index);
  return Number.isSafeInteger(value) ? value : null;
}

function declaredTracks(bytes: Uint8Array, tracks: Element): ReadonlySet<number> | null {
  const entries = elements(bytes, tracks.start, tracks.end);
  if (entries === null || entries.length === 0) return null;
  const numbers = new Set<number>();
  for (const entry of entries) {
    if (entry.id === 0xec || entry.id === 0xbf) continue;
    if (entry.id !== TRACK_ENTRY) return null;
    const fields = elements(bytes, entry.start, entry.end);
    if (fields === null) return null;
    const only = (id: number) => {
      const found = fields.filter((field) => field.id === id);
      return found.length === 1 ? found[0] : undefined;
    };
    const number = only(0xd7);
    const type = only(0x83);
    const codec = only(0x86);
    if (number === undefined || type === undefined || codec === undefined) return null;
    const trackNumber = uintElement(bytes, number);
    const trackType = uintElement(bytes, type);
    if (codec.end - codec.start > 8) return null;
    const codecId = String.fromCharCode(...bytes.subarray(codec.start, codec.end));
    if (trackNumber === null || trackNumber === 0 || numbers.has(trackNumber)) return null;
    if (trackType === null || WEBM_CODECS.get(codecId) !== trackType) return null;
    numbers.add(trackNumber);
  }
  return numbers.size > 0 ? numbers : null;
}

function clusterHasFrame(bytes: Uint8Array, cluster: Element, tracks: ReadonlySet<number>): boolean {
  const blocks = elements(bytes, cluster.start, cluster.end);
  if (blocks === null) return false;
  return blocks.some((block) => {
    if (block.id !== 0xa3 || block.end - block.start < 5) return false;
    const first = at(bytes, block.start);
    const trackLength = Math.clz32(first) - 23;
    if (trackLength > 8 || block.start + trackLength + 4 > block.end) return false;
    let track = first & (0xff >> trackLength);
    for (let index = 1; index < trackLength; index += 1) track = track * 256 + at(bytes, block.start + index);
    return tracks.has(track);
  });
}

export function wellFormedWebm(bytes: Uint8Array): boolean {
  const [head, segment, ...rest] = elements(bytes, 0, bytes.length) ?? [];
  if (head?.id !== EBML || segment?.id !== SEGMENT || rest.length > 0) return false;
  const header = elements(bytes, head.start, head.end);
  const doctypes = header?.filter((element) => element.id === DOCTYPE) ?? [];
  const doctype = doctypes[0];
  if (doctypes.length !== 1 || doctype === undefined || doctype.end - doctype.start < 4 || String.fromCharCode(...bytes.subarray(doctype.start, doctype.start + 4)) !== "webm" || !bytes.subarray(doctype.start + 4, doctype.end).every((byte) => byte === 0)) return false;
  const parts = elements(bytes, segment.start, segment.end);
  if (parts === null || !parts.every((part) => SEGMENT_PARTS.has(part.id) && (part.id !== 0xec || part.end - part.start <= MAX_PADDING_TEXT || bytes.subarray(part.start, part.end).every((byte) => byte === 0)))) return false;
  const trackParts = parts.filter((part) => part.id === TRACKS);
  if (trackParts.length !== 1 || trackParts[0] === undefined) return false;
  const tracks = declaredTracks(bytes, trackParts[0]);
  if (tracks === null) return false;
  return parts.some((part) => part.id === CLUSTER && clusterHasFrame(bytes, part, tracks));
}
