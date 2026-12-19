/** Canonical placeholder replacing redacted secrets. */
export const REDACTED = "[REDACTED]";

const RELATIVE_URL_SENTINEL_ORIGIN = "http://vibestack-relative.invalid";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const SECRET_HEADER_EXACT = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "api-key",
  "x-auth-token",
  "x-access-token",
  "x-refresh-token",
  "x-csrf-token",
  "x-xsrf-token",
  "x-secret-key",
  "x-webhook-secret",
  "x-signature",
  "stripe-signature",
  "x-slack-signature",
  "x-hub-signature",
  "x-hub-signature-256",
  "x-goog-api-key",
  "anthropic-api-key",
  "openai-api-key",
  "x-cartesia-api-key",
  "x-helius-api-key",
  "x-alchemy-token",
  "x-session-id",
  "session-id",
]);

const SECRET_HEADER_FRAGMENT = /(?:secret|token|key|password|passwd|credential|auth|cookie|signature)/i;

const SECRET_QUERY_EXACT = new Set([
  "key",
  "api_key",
  "apikey",
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "client_secret",
  "secret",
  "password",
  "passwd",
  "auth",
  "credential",
  "signature",
  "sig",
  "x-amz-signature",
  "x-amz-credential",
  "x-amz-security-token",
  "code",
]);

const SAFE_TELEMETRY_KEYS = new Set([
  "prompt_tokens",
  "completion_tokens",
  "total_tokens",
  "input_tokens",
  "output_tokens",
  "cached_tokens",
  "reasoning_tokens",
  "max_tokens",
  "max_completion_tokens",
  "token_count",
  "tokens",
  "token_usage",
  "author",
  "authors",
  "keyboard",
  "key_count",
  "primary_key",
  "sort_key",
]);

const URL_LIKE_KEY = /(?:^|[_-])(?:url|uri|href|location|redirect|endpoint|callback|link|next)(?:$|[_-])/i;

interface SecretPattern {
  readonly name: string;
  readonly regex: RegExp;
}

const SECRET_VALUE_PATTERNS: readonly SecretPattern[] = [
  { name: "jwt", regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])/g },
  { name: "sk-key", regex: /\bsk[-_](?:live|test|proj|ant|svcacct)?[-_A-Za-z0-9]{8,}(?![-_A-Za-z0-9])/g },
  { name: "webhook-or-restricted-key", regex: /\b(?:whsec|rk_live|rk_test)_[A-Za-z0-9]{10,}(?![A-Za-z0-9])/g },
  { name: "github-token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}(?![A-Za-z0-9])/g },
  { name: "github-pat", regex: /\bgithub_pat_[A-Za-z0-9_]{20,}(?![A-Za-z0-9_])/g },
  { name: "slack-token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}(?![A-Za-z0-9-])/g },
  { name: "google-api-key", regex: /\bAIza[0-9A-Za-z_-]{20,}(?![0-9A-Za-z_-])/g },
  { name: "aws-access-key", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}(?![0-9A-Z])/g },
  { name: "pypi-token", regex: /\bpypi-AgEI[A-Za-z0-9_-]{20,}\b/g },
  { name: "crates-token", regex: /\bcio[A-Za-z0-9]{20,}\b/g },
  { name: "npm-token", regex: /\bnpm_[A-Za-z0-9]{20,}\b/g },
  {
    name: "rpc-provider-url-key",
    regex: /\b(?:https?|wss?):\/\/[a-z0-9.-]+\.(?:g\.alchemy\.com\/v2\/|infura\.io\/(?:ws\/)?v3\/|helius-rpc\.com\/\?api-key=)[A-Za-z0-9_-]{12,}/gi,
  },
  {
    name: "rpc-provider-url-key",
    regex: /\b(?:https?|wss?):\/\/rpc\.ankr\.com\/(?:premium-(?:http|ws)\/)?[a-z0-9_-]+\/(?:ws\/)?[0-9a-fA-F]{64}(?![0-9A-Za-z_-])/gi,
  },
  {
    name: "private-key-pem",
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
  },
  { name: "bearer-token", regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi },
  { name: "basic-auth", regex: /\bBasic\s+[A-Za-z0-9+/=]{6,}/gi },
  {
    name: "url-userinfo",
    regex: /\b(?:https?|wss?|postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|ftps?|sftp|ldaps?|smtps?):\/\/[^\s/@"'`<>]*:[^\s/@"'`<>]+@[^\s"'`<>]+/gi,
  },
];

const RPC_PATH_HOST_RE = /(?:\.g\.alchemy\.com|\.infura\.io)$/i;
const RPC_PATH_KEY_RE = /^(\/(?:ws\/)?v[23]\/)([A-Za-z0-9_-]{12,})(.*)$/;
const ANKR_PATH_KEY_RE = /^(\/(?:premium-(?:http|ws)\/)?[a-z0-9_-]+\/(?:ws\/)?)[0-9a-fA-F]{64}(?![0-9A-Za-z_-])/;
const EVM_PRIVATE_KEY_CONTEXT_RE = /(?:private|signer|deployer|mnemonic|seed|secret|key)/i;
const EVM_PRIVATE_KEY_RE = /\b(?:0x)?[0-9a-fA-F]{64}\b/g;
const SOLANA_KEYPAIR_CONTEXT_RE = /(?:keypair|secret|private)/i;

const INLINE_ABSOLUTE_URL_RE = /\b(?:https?|wss?|postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|ftps?|sftp|ldaps?|smtps?):\/\/[^\s"'`<>()]+/gi;
const INLINE_SECRET_PARAM_RE =
  /([?&#])(key|api[_-]?key|apikey|token|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|secret|client[_-]?secret|sig|signature|password|passwd|auth|credential|jwt|private[_-]?key|session[_-]?id|session|sid|x-amz-signature|x-amz-credential|x-amz-security-token|code)=([^&#\s"'`<>]+)/gi;

const VALID_VOLATILE_KINDS = new Set<string>([
  "uuid",
  "iso-date",
  "unix-timestamp",
  "request-id",
  "nonce",
  "signature",
]);

/** Detected unredacted secret finding produced by {@link findSecrets}. */
export interface SecretMatch {
  readonly path: string;
  readonly reason: string;
}

/** Error raised by {@link assertNoSecrets} whenever an unredacted secret is detected. */
export class SecretLeakError extends Error {
  readonly matches: readonly SecretMatch[];

  constructor(matches: readonly SecretMatch[], context?: string) {
    const summary = matches.map((m) => `${m.path} (${m.reason})`).join(", ");
    super(`Refusing to emit unredacted secret${context ? ` in ${context}` : ""}: ${summary}`);
    this.name = "SecretLeakError";
    this.matches = matches;
  }
}

function hasOnlyKeys(rec: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = Object.keys(rec);
  return keys.every((k) => allowed.includes(k));
}

/** Structural runtime check for `ShapeNode` descriptors (holds only type tags, never raw secret values). */
export function isShapeNodeLike(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  const kind = rec.kind;
  if (typeof kind !== "string") return false;

  switch (kind) {
    case "null":
    case "boolean":
    case "unknown":
      return hasOnlyKeys(rec, ["kind"]);
    case "number":
      return (
        hasOnlyKeys(rec, ["kind", "volatile"]) &&
        (rec.volatile === undefined || rec.volatile === "unix-timestamp")
      );
    case "string":
      return (
        hasOnlyKeys(rec, ["kind", "volatile"]) &&
        (rec.volatile === undefined || (typeof rec.volatile === "string" && VALID_VOLATILE_KINDS.has(rec.volatile)))
      );
    case "array":
      return (
        hasOnlyKeys(rec, ["kind", "item", "empty"]) &&
        isShapeNodeLike(rec.item) &&
        (rec.empty === undefined || typeof rec.empty === "boolean")
      );
    case "object": {
      if (!hasOnlyKeys(rec, ["kind", "fields"])) return false;
      if (typeof rec.fields !== "object" || rec.fields === null || Array.isArray(rec.fields)) return false;
      return Object.values(rec.fields as Record<string, unknown>).every((v) => isShapeNodeLike(v));
    }
    case "union":
      return (
        hasOnlyKeys(rec, ["kind", "variants"]) &&
        Array.isArray(rec.variants) &&
        rec.variants.every((v) => isShapeNodeLike(v))
      );
    default:
      return false;
  }
}

/** Structural runtime check for `ResponseShape` descriptors. */
export function isResponseShapeLike(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return (
    hasOnlyKeys(rec, ["status", "contentType", "body"]) &&
    typeof rec.status === "number" &&
    typeof rec.contentType === "string" &&
    isShapeNodeLike(rec.body)
  );
}

function splitIdentifierWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Determine whether a JSON/object key name denotes a sensitive credential field (singular or plural). */
export function isSecretKeyName(key: string): boolean {
  const lower = key.toLowerCase();
  if (SAFE_TELEMETRY_KEYS.has(lower)) return false;
  const words = splitIdentifierWords(key);
  if (words.length === 0) return false;
  const normalized = words.join("_");
  if (SAFE_TELEMETRY_KEYS.has(normalized)) return false;
  if (normalized === "session" || normalized === "session_id" || normalized === "sid") return true;
  for (const word of words) {
    if (
      word === "secret" ||
      word === "secrets" ||
      word === "password" ||
      word === "passwords" ||
      word === "passwd" ||
      word === "passwds" ||
      word === "credential" ||
      word === "credentials" ||
      word === "cookie" ||
      word === "cookies" ||
      word === "authorization" ||
      word === "bearer" ||
      word === "jwt" ||
      word === "jwts" ||
      word === "apikey" ||
      word === "apikeys" ||
      word === "privatekey" ||
      word === "privatekeys" ||
      word === "mnemonic" ||
      word === "mnemonics" ||
      word === "passphrase" ||
      word === "passphrases"
    ) {
      return true;
    }
  }
  if (words.at(-1) === "phrase" && words.some((word) => word === "seed" || word === "recovery" || word === "backup")) {
    return true;
  }
  const last = words.at(-1);
  if (
    last === "key" ||
    last === "keys" ||
    last === "token" ||
    last === "tokens" ||
    last === "auth" ||
    last === "signature" ||
    last === "signatures" ||
    last === "sig"
  ) {
    return true;
  }
  if (words[0] === "auth" || words[0] === "oauth") {
    return true;
  }
  return false;
}

/** Determine whether an HTTP header name is sensitive and must be redacted. */
export function isSecretHeaderName(name: string): boolean {
  const lower = name.toLowerCase();
  return SECRET_HEADER_EXACT.has(lower) || SECRET_HEADER_FRAGMENT.test(lower);
}

function isSecretParamName(name: string): boolean {
  const lower = name.toLowerCase();
  return SECRET_QUERY_EXACT.has(lower) || isSecretKeyName(name);
}

function isRedactedToken(value: string): boolean {
  if (value === REDACTED || value === "") return true;
  try {
    return decodeURIComponent(value) === REDACTED;
  } catch {
    return false;
  }
}

// Encoding-wrapped credentials: the same secret, carried inside an encoding
// layer (percent-encoding, HTML entities, unicode escapes, zero-width /
// fullwidth obfuscation, base64, hex) so no plaintext pattern or label ever
// appears. One decoder table finds candidate spans; one shared predicate
// decides whether the decoded text is credential evidence, reusing the
// plaintext patterns and the secret-key predicate so an encoded credential
// is judged exactly like its plaintext form. Benign encoded text (encoded
// URLs, descriptors, telemetry labels, digests, public headers) decodes to
// no evidence and stays byte-identical.

const ENCODED_DESCRIPTOR_VALUES = new Set([
  "required",
  "optional",
  "string",
  "number",
  "boolean",
  "true",
  "false",
  "null",
  "none",
  "undefined",
  "missing",
  "present",
  "enabled",
  "disabled",
  "policy",
  "count",
]);

const ENCODED_LABEL_ALIASES = new Set(["pwd", "pin", "passcode", "otp", "totp"]);

const SHORT_CODE_LABELS = new Set(["pin", "passcode", "otp", "totp"]);

function isSecretAssignment(label: string, rawValue: string): boolean {
  const value = rawValue.replace(/[.)]+$/, "");
  // A short numeric code is still a credential under a code label
  // (`pin=123`, `otp=123`); other labels keep the 4-character floor so
  // benign short values (`page=2`) stay untouched.
  const shortCode =
    SHORT_CODE_LABELS.has(label.toLowerCase()) && /^\d{3}$/.test(value);
  if (value.length < 4 && !shortCode) return false;
  if (ENCODED_DESCRIPTOR_VALUES.has(value.toLowerCase())) return false;
  if (
    value.startsWith("<") ||
    value.startsWith("${") ||
    value.startsWith("{{") ||
    value === REDACTED ||
    value.startsWith("[REDACTED") ||
    /^\*+$/.test(value) ||
    /^x{4,}$/i.test(value)
  ) {
    return false;
  }
  return (
    isSecretKeyName(label) ||
    ENCODED_LABEL_ALIASES.has(label.toLowerCase()) ||
    SECRET_QUERY_EXACT.has(label.toLowerCase())
  );
}

function decodedAssignmentEvidence(decoded: string): boolean {
  const assignmentRe =
    /(?<![A-Za-z0-9_-])["']?([A-Za-z][A-Za-z0-9_-]{1,48})["']?\s*(?:[:=]|\bis\b)\s*["']?([^\s"'&,;}\]<#?|]+)/g;
  for (const match of decoded.matchAll(assignmentRe)) {
    if (isSecretAssignment(match[1]!, match[2]!)) return true;
  }
  return false;
}

// URL query/fragment values arrive here already percent-decoded by the URL
// parser, so an encoded nested credential (`next=%2Fhome%3Ftoken%3D…`)
// surfaces as a plain assignment inside the decoded value. Scrub just that
// assignment's value, preserving the surrounding decoded neighbours.
function redactDecodedAssignments(value: string): string {
  return value.replace(
    /(?<![A-Za-z0-9_-])(["']?([A-Za-z][A-Za-z0-9_-]{1,48})["']?\s*(?:[:=]|\bis\b)\s*["']?)([^\s"'&,;}\]<#?|]+)/g,
    (full, prefix: string, label: string, assigned: string) =>
      isSecretAssignment(label, assigned) ? `${prefix}${REDACTED}` : full,
  );
}

function percentDecode(span: string): string {
  let out = span;
  for (let round = 0; round < 3; round += 1) {
    if (!/%[0-9A-Fa-f]{2}/.test(out)) break;
    out = out.replace(/%([0-9A-Fa-f]{2})/g, (_full, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  }
  return out;
}

const HTML_NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  equals: "=",
  colon: ":",
  sol: "/",
  commat: "@",
  num: "#",
  percnt: "%",
  semi: ";",
  quest: "?",
  lowbar: "_",
  hyphen: "-",
  period: ".",
  plus: "+",
  ast: "*",
  dollar: "$",
  excl: "!",
  lpar: "(",
  rpar: ")",
  comma: ",",
  lsqb: "[",
  rsqb: "]",
  lcub: "{",
  rcub: "}",
  verbar: "|",
  bsol: "\\",
  grave: "`",
  tilde: "~",
  circ: "^",
};

function htmlEntityDecode(span: string): string {
  let out = span;
  for (let round = 0; round < 3; round += 1) {
    if (!/&(?:#\d+|#(?:x|X)[0-9A-Fa-f]+|[A-Za-z]+);/.test(out)) break;
    out = out.replace(/&(#\d+|#(?:x|X)[0-9A-Fa-f]+|[A-Za-z]+);/g, (full, body: string) => {
      if (body.startsWith("#x") || body.startsWith("#X")) {
        const code = Number.parseInt(body.slice(2), 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : full;
      }
      if (body.startsWith("#")) {
        const code = Number.parseInt(body.slice(1), 10);
        return code <= 0x10ffff ? String.fromCodePoint(code) : full;
      }
      return HTML_NAMED_ENTITIES[body.toLowerCase()] ?? full;
    });
  }
  return out;
}

function unicodeEscapeDecode(span: string): string {
  let out = span;
  for (let round = 0; round < 3; round += 1) {
    if (!/\\(?:u\{[0-9A-Fa-f]{1,6}\}|u[0-9A-Fa-f]{4}|x[0-9A-Fa-f]{2})/.test(out)) break;
    out = out.replace(
      /\\(?:u\{([0-9A-Fa-f]{1,6})\}|u([0-9A-Fa-f]{4})|x([0-9A-Fa-f]{2}))/g,
      (full, braced?: string, plain?: string, hex?: string) => {
        const code = Number.parseInt(braced ?? plain ?? hex!, 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : full;
      },
    );
  }
  return out;
}

function unicodeNormalizeDecode(span: string): string {
  return span.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "").normalize("NFKC");
}

function printableBytesToString(bytes: readonly number[]): string | undefined {
  let out = "";
  for (const byte of bytes) {
    if (byte === 0x09 || byte === 0x0a || byte === 0x0d) {
      out += String.fromCharCode(byte);
    } else if (byte >= 0x20 && byte <= 0x7e) {
      out += String.fromCharCode(byte);
    } else {
      return undefined;
    }
  }
  return out;
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64Decode(span: string): string | undefined {
  // MIME-style wrapping carries the same blob across whitespace/newlines.
  const compact = span.replace(/\s+/g, "");
  const unpadded = compact.replace(/=+$/, "");
  if (unpadded.length < 16 || unpadded.length % 4 === 1) return undefined;
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const char of unpadded) {
    const normalized = char === "-" ? "+" : char === "_" ? "/" : char;
    const value = BASE64_ALPHABET.indexOf(normalized);
    if (value < 0) return undefined;
    accumulator = (accumulator << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >> bits) & 0xff);
    }
  }
  // Canonical-form check: re-encoding must reproduce the candidate, so a
  // long identifier that merely uses the base64 alphabet is not a blob.
  let reencoded = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = bytes.slice(i, i + 3);
    const triple = (chunk[0]! << 16) | ((chunk[1] ?? 0) << 8) | (chunk[2] ?? 0);
    reencoded += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    reencoded += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    if (chunk.length > 1) reencoded += BASE64_ALPHABET[(triple >> 6) & 0x3f];
    if (chunk.length > 2) reencoded += BASE64_ALPHABET[triple & 0x3f];
  }
  const urlSafe = unpadded.includes("-") || unpadded.includes("_");
  const canonical = urlSafe ? reencoded.replaceAll("+", "-").replaceAll("/", "_") : reencoded;
  if (canonical !== unpadded) return undefined;
  return printableBytesToString(bytes);
}

function hexDecode(span: string): string | undefined {
  const hex = span.startsWith("0x") || span.startsWith("0X") ? span.slice(2) : span;
  if (hex.length < 32 || hex.length % 2 !== 0) return undefined;
  const bytes: number[] = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(Number.parseInt(hex.slice(i, i + 2), 16));
  }
  return printableBytesToString(bytes);
}

function decodedSecretEvidence(decoded: string, depth = 0): boolean {
  if (!decoded || decoded.length > 8192) return false;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(decoded)) return true;
  }
  if (/[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/.test(decoded)) return true;
  if (decodedAssignmentEvidence(decoded)) return true;
  if (depth >= 2) return false;
  // One more encoding layer inside the first (double-encoded values, a
  // base64 blob wrapping a percent-encoded assignment, and so on).
  const transforms = [
    percentDecode(decoded),
    htmlEntityDecode(decoded),
    unicodeEscapeDecode(decoded),
    unicodeNormalizeDecode(decoded),
  ];
  for (const transformed of transforms) {
    if (transformed !== decoded && decodedSecretEvidence(transformed, depth + 1)) return true;
  }
  const trimmed = decoded.trim();
  if (/^[A-Za-z0-9+/=_\s-]{16,}$/.test(trimmed)) {
    const innerBase64 = base64Decode(trimmed);
    if (innerBase64 !== undefined && decodedSecretEvidence(innerBase64, depth + 1)) return true;
    const innerHex = hexDecode(trimmed);
    if (innerHex !== undefined && decodedSecretEvidence(innerHex, depth + 1)) return true;
  }
  return false;
}

interface EncodedCredentialDecoder {
  readonly name: string;
  readonly candidate: RegExp;
  readonly decode: (span: string) => string | undefined;
  readonly textual: boolean;
}

const ENCODED_CREDENTIAL_DECODERS: readonly EncodedCredentialDecoder[] = [
  {
    name: "percent",
    candidate:
      /[A-Za-z0-9._~!$&'()*+,;=:@/?#[\]-]*(?:%[0-9A-Fa-f]{2}[A-Za-z0-9._~!$&'()*+,;=:@/?#[\]-]*)+/g,
    decode: percentDecode,
    textual: true,
  },
  {
    name: "html-entity",
    candidate:
      /[A-Za-z0-9._~!$'()*+,;=:@/?#[\]-]*(?:&(?:#\d+|#(?:x|X)[0-9A-Fa-f]+|[A-Za-z]+);[A-Za-z0-9._~!$'()*+,;=:@/?#[\]-]*)+/g,
    decode: htmlEntityDecode,
    textual: true,
  },
  {
    name: "unicode-escape",
    candidate:
      /[A-Za-z0-9._~!$&'()*+,;=:@/?#[\]-]*(?:\\(?:u\{[0-9A-Fa-f]{1,6}\}|u[0-9A-Fa-f]{4}|x[0-9A-Fa-f]{2})[A-Za-z0-9._~!$&'()*+,;=:@/?#[\]-]*)+/g,
    decode: unicodeEscapeDecode,
    textual: true,
  },
  {
    name: "unicode-normalization",
    candidate: /[A-Za-z0-9._~!$&'()*+,;=:@/?#[\]\uFF01-\uFF5E\u200B-\u200D\uFEFF\u00AD-]+/g,
    decode: (span) =>
      /[\uFF01-\uFF5E\u200B-\u200D\uFEFF\u00AD]/.test(span) ? unicodeNormalizeDecode(span) : undefined,
    textual: true,
  },
  {
    name: "hex",
    candidate: /\b0[xX][0-9A-Fa-f]{32,}\b|\b[0-9A-Fa-f]{32,}\b/g,
    decode: hexDecode,
    textual: false,
  },
  {
    name: "base64",
    candidate:
      /\b(?:[A-Za-z0-9+/_-]{8,}(?:[ \t\r\n]+[A-Za-z0-9+/_-]{8,})+={0,2}|[A-Za-z0-9+/_-]{16,}={0,2})(?![A-Za-z0-9+/_=-])/g,
    decode: base64Decode,
    textual: false,
  },
];

interface EncodedCredentialMatch {
  readonly start: number;
  readonly end: number;
  readonly name: string;
}

// A textual span may carry benign neighbours around the encoded credential
// (`next=%2Fcb%3Ftoken%3D…`, `token%3D…%26page%3D2`, `status%3Dok,token%3D…`).
// Shrink to the encoded
// credential alone, but only across a separator boundary and only when the
// part left behind carries no credential evidence of its own, so shrinking
// can never strand half a secret.
function shrinkEncodedSpan(
  decoder: EncodedCredentialDecoder,
  span: string,
): readonly [number, number] {
  let start = 0;
  let end = span.length;
  // Bound the work: each evidence() call re-decodes and re-runs the full
  // predicate, so trying every separator boundary in a near-8192-char
  // separator-dense span is quadratic. Cap attempts per side; when the cap
  // is spent the whole span is redacted instead of shrunk, which is the
  // safe direction (never a stranded secret).
  const MAX_SHRINK_ATTEMPTS = 32;
  let attempts = 0;
  const evidence = (text: string): boolean => {
    const decoded = decoder.decode(text);
    return decoded !== undefined && decoded !== text && decodedSecretEvidence(decoded);
  };
  for (let cut = 1; cut < end; cut += 1) {
    const boundary =
      /[?&#=;,]/.test(span[cut - 1]!) || /^%(?:3F|26|23|3B|2C)/i.test(span.slice(cut, cut + 3));
    if (!boundary) continue;
    if (attempts >= MAX_SHRINK_ATTEMPTS) break;
    attempts += 1;
    // An encoded comma is a field separator like a literal one: keep it with the field before it.
    const from = /^%2C/i.test(span.slice(cut, cut + 3)) ? cut + 3 : cut;
    if (evidence(span.slice(from, end)) && !evidence(span.slice(start, from))) {
      start = from;
    }
  }
  attempts = 0;
  for (let cut = end - 1; cut > start; cut -= 1) {
    const boundary =
      /[?&#;,]/.test(span[cut]!) || /^%(?:3F|26|23|3B|2C)/i.test(span.slice(cut, cut + 3));
    if (!boundary) continue;
    if (attempts >= MAX_SHRINK_ATTEMPTS) break;
    attempts += 1;
    if (evidence(span.slice(start, cut)) && !evidence(span.slice(cut, end))) {
      end = cut;
    }
  }
  return [start, end];
}

function findEncodedCredentialMatches(text: string): EncodedCredentialMatch[] {
  const found: EncodedCredentialMatch[] = [];
  for (const decoder of ENCODED_CREDENTIAL_DECODERS) {
    decoder.candidate.lastIndex = 0;
    for (const match of text.matchAll(decoder.candidate)) {
      const span = match[0];
      if (span.length > 8192) continue;
      // A whitespace-joined base64 candidate may have absorbed a benign
      // neighbouring word; if the whole span carries no evidence, retry
      // each chunk alone so a real blob beside prose still redacts.
      const tries: readonly (readonly [string, number])[] =
        decoder.name === "base64" && /\s/.test(span)
          ? [
              [span, 0],
              ...[...span.matchAll(/\S+/g)].map(
                (chunk) => [chunk[0], chunk.index] as const,
              ),
            ]
          : [[span, 0]];
      for (const [candidate, offset] of tries) {
        const decoded = decoder.decode(candidate);
        if (decoded === undefined || decoded === candidate) continue;
        if (!decodedSecretEvidence(decoded)) continue;
        let start = match.index + offset;
        let end = start + candidate.length;
        if (decoder.textual) {
          const [innerStart, innerEnd] = shrinkEncodedSpan(decoder, candidate);
          start += innerStart;
          end = match.index + offset + innerEnd;
        }
        found.push({ start, end, name: decoder.name });
        break;
      }
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const kept: EncodedCredentialMatch[] = [];
  for (const match of found) {
    if (kept.some((other) => match.start < other.end && other.start < match.end)) continue;
    kept.push(match);
  }
  return kept;
}

function redactEncodedCredentials(text: string): string {
  const matches = findEncodedCredentialMatches(text);
  if (matches.length === 0) return text;
  let out = "";
  let cursor = 0;
  for (const match of matches) {
    out += text.slice(cursor, match.start) + REDACTED;
    cursor = match.end;
  }
  return out + text.slice(cursor);
}

function redactPatternMatches(text: string): string {
  let out = text;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    out = out.replace(pattern.regex, REDACTED);
  }
  return redactEncodedCredentials(out);
}

function redactParamString(raw: string): string {
  if (!raw) return raw;
  if (!raw.includes("=")) return redactPatternMatches(raw);
  const next = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(raw)) {
    if (isSecretParamName(k)) {
      next.append(k, v === "" ? "" : REDACTED);
    } else {
      next.append(k, redactDecodedAssignments(redactPatternMatches(v)));
    }
  }
  return next.toString().replaceAll("%5BREDACTED%5D", REDACTED);
}

function isRelativeUrlString(value: string): boolean {
  return value.startsWith("/") && (value.includes("?") || value.includes("#"));
}

function isUrlHeaderName(lowerKey: string): boolean {
  return lowerKey === "location" || lowerKey === "referer" || lowerKey === "referrer" || URL_LIKE_KEY.test(lowerKey);
}

function isSolanaKeypairBytes(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === 64 &&
    value.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 255)
  );
}

function hasEvmKeyContext(currentKey?: string, inheritedSecretKey?: string): boolean {
  return Boolean(
    (currentKey && EVM_PRIVATE_KEY_CONTEXT_RE.test(currentKey)) ||
    (inheritedSecretKey && EVM_PRIVATE_KEY_CONTEXT_RE.test(inheritedSecretKey)),
  );
}

function hasSolanaKeypairContext(currentKey?: string, inheritedSecretKey?: string): boolean {
  return Boolean(
    (currentKey && SOLANA_KEYPAIR_CONTEXT_RE.test(currentKey)) ||
    (inheritedSecretKey && SOLANA_KEYPAIR_CONTEXT_RE.test(inheritedSecretKey)),
  );
}

function redactContextualEvmPrivateKeys(text: string): string {
  EVM_PRIVATE_KEY_RE.lastIndex = 0;
  return text.replace(EVM_PRIVATE_KEY_RE, REDACTED);
}

function containsEvmPrivateKey(text: string): boolean {
  EVM_PRIVATE_KEY_RE.lastIndex = 0;
  return EVM_PRIVATE_KEY_RE.test(text);
}

function redactInlineParamsAndPatterns(text: string): string {
  INLINE_SECRET_PARAM_RE.lastIndex = 0;
  const scrubbed = text.replace(INLINE_SECRET_PARAM_RE, (full, sep: string, param: string, val: string) =>
    isRedactedToken(val) ? full : `${sep}${param}=${REDACTED}`,
  );
  return redactPatternMatches(scrubbed);
}

function redactParsedUrl(rawUrl: string): string | undefined {
  const isAbsolute = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl);
  const isRelative = !isAbsolute && (rawUrl.startsWith("/") || rawUrl.startsWith("?") || rawUrl.startsWith("#"));
  if (!isAbsolute && !isRelative) return undefined;
  try {
    const parsed = isAbsolute ? new URL(rawUrl) : new URL(rawUrl, RELATIVE_URL_SENTINEL_ORIGIN);
    if (parsed.username) parsed.username = REDACTED;
    if (parsed.password) parsed.password = REDACTED;
    if (parsed.search) {
      const nextParams = new URLSearchParams();
      for (const [key, value] of parsed.searchParams) {
        if (isSecretParamName(key)) {
          nextParams.append(key, value === "" ? "" : REDACTED);
        } else {
          nextParams.append(key, redactDecodedAssignments(redactPatternMatches(value)));
        }
      }
      const serialized = nextParams.toString().replaceAll("%5BREDACTED%5D", REDACTED);
      parsed.search = serialized ? `?${serialized}` : "";
    }
    if (parsed.hash && parsed.hash.length > 1) {
      const frag = parsed.hash.slice(1);
      parsed.hash = `#${redactParamString(frag)}`;
    }
    let pathname = redactPatternMatches(parsed.pathname);
    if (isAbsolute && RPC_PATH_HOST_RE.test(parsed.hostname)) {
      pathname = pathname.replace(RPC_PATH_KEY_RE, `$1${REDACTED}$3`);
    }
    if (isAbsolute && parsed.hostname === "rpc.ankr.com") {
      pathname = pathname.replace(ANKR_PATH_KEY_RE, `$1${REDACTED}`);
    }
    parsed.pathname = pathname;
    const full = parsed.toString();
    if (!isAbsolute && full.startsWith(RELATIVE_URL_SENTINEL_ORIGIN)) {
      const stripped = full.slice(RELATIVE_URL_SENTINEL_ORIGIN.length);
      if (rawUrl.startsWith("?") || rawUrl.startsWith("#")) {
        return stripped.replace(/^\//, "");
      }
      return stripped;
    }
    return full;
  } catch {
    return undefined;
  }
}

/** Redact userinfo, secret query parameters, secret `#fragment` parameters, and inline secret patterns from absolute or relative URLs. */
export function redactUrl(rawUrl: string): string {
  const parsed = redactParsedUrl(rawUrl);
  if (parsed !== undefined) return parsed;
  return redactStringSecrets(rawUrl);
}

/** Scrub any inline URLs (userinfo/query/fragment secrets), relative secret params, and known token/key patterns in an arbitrary string. */
export function redactStringSecrets(text: string): string {
  if (!text || text === REDACTED) return text;
  if (isRelativeUrlString(text)) {
    const parsed = redactParsedUrl(text);
    if (parsed !== undefined) return redactInlineParamsAndPatterns(parsed);
  }
  INLINE_ABSOLUTE_URL_RE.lastIndex = 0;
  const out = text.replace(INLINE_ABSOLUTE_URL_RE, (matchedUrl) => redactParsedUrl(matchedUrl) ?? redactInlineParamsAndPatterns(matchedUrl));
  return redactInlineParamsAndPatterns(out);
}

/** Redact sensitive HTTP headers (auth, cookies, API keys, signatures), URL headers (`location`), and inline secret tokens. */
export function redactHeaders(
  headers: Readonly<Record<string, string | readonly string[] | undefined>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(headers)) {
    if (rawValue === undefined) continue;
    const key = rawKey.toLowerCase();
    if (FORBIDDEN_KEYS.has(key)) continue;
    const joined = typeof rawValue === "string" ? rawValue : rawValue.join(", ");
    if (isSecretHeaderName(key)) {
      out[key] = joined === "" ? "" : REDACTED;
    } else if (isUrlHeaderName(key)) {
      out[key] = redactUrl(joined);
    } else {
      out[key] = redactStringSecrets(joined);
    }
  }
  return out;
}

function redactHeadersObject(
  headersObj: Record<string, unknown>,
  seen: WeakSet<object>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, entry] of Object.entries(headersObj)) {
    if (FORBIDDEN_KEYS.has(rawKey)) continue;
    const lower = rawKey.toLowerCase();
    if (isSecretHeaderName(lower)) {
      if (typeof entry === "string") {
        out[rawKey] = entry.length === 0 ? "" : REDACTED;
      } else if (entry !== null && typeof entry === "object") {
        out[rawKey] = redactValueInner(entry, seen, rawKey, rawKey);
      } else {
        out[rawKey] = entry;
      }
    } else if (isUrlHeaderName(lower)) {
      if (typeof entry === "string") {
        out[rawKey] = redactUrl(entry);
      } else {
        out[rawKey] = redactValueInner(entry, seen, undefined, rawKey);
      }
    } else {
      out[rawKey] = redactValueInner(entry, seen, undefined, rawKey);
    }
  }
  return out;
}

function redactValueInner(
  value: unknown,
  seen: WeakSet<object>,
  inheritedSecretKey?: string,
  currentKey?: string,
): unknown {
  if (typeof value === "string") {
    if (inheritedSecretKey !== undefined) {
      return value.length === 0 ? "" : REDACTED;
    }
    const scrubbed = currentKey && URL_LIKE_KEY.test(currentKey) ? redactUrl(value) : redactStringSecrets(value);
    return hasEvmKeyContext(currentKey, inheritedSecretKey) ? redactContextualEvmPrivateKeys(scrubbed) : scrubbed;
  }
  if (typeof value === "number" || typeof value === "bigint") {
    return inheritedSecretKey !== undefined ? REDACTED : value;
  }
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[Circular]";
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (hasSolanaKeypairContext(currentKey, inheritedSecretKey) && isSolanaKeypairBytes(value)) {
        return REDACTED;
      }
      return value.map((item) => redactValueInner(item, seen, inheritedSecretKey, currentKey));
    }

    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (
        inheritedSecretKey === undefined &&
        key === "headers" &&
        entry !== null &&
        typeof entry === "object" &&
        !Array.isArray(entry)
      ) {
        out[key] = redactHeadersObject(entry as Record<string, unknown>, seen);
        continue;
      }
      const secretKey = isSecretKeyName(key) ? key : inheritedSecretKey;
      if (secretKey !== undefined) {
        if (typeof entry === "string") {
          out[key] = entry.length === 0 ? "" : REDACTED;
        } else if (entry !== null && typeof entry === "object") {
          out[key] = redactValueInner(entry, seen, secretKey, key);
        } else if (typeof entry === "number" || typeof entry === "bigint") {
          out[key] = REDACTED;
        } else {
          out[key] = entry;
        }
      } else {
        out[key] = redactValueInner(entry, seen, undefined, key);
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/** Deep-clone and strictly redact any secret keys, secret arrays/objects, URLs, headers, or secret token patterns in a JSON payload. */
export function redactPayload<T>(value: T): T {
  return redactValueInner(value, new WeakSet<object>()) as T;
}

function matchStringSecretPatterns(text: string): string[] {
  const reasons: string[] = [];
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(text)) reasons.push(pattern.name);
  }
  for (const match of findEncodedCredentialMatches(text)) {
    const reason = `encoded-credential:${match.name}`;
    if (!reasons.includes(reason)) reasons.push(reason);
  }
  return reasons;
}

function scanUrlSecrets(rawUrl: string, currentPath: string, out: SecretMatch[]): boolean {
  const isAbsolute = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl);
  const isRelative = !isAbsolute && (rawUrl.startsWith("/") || rawUrl.startsWith("?") || rawUrl.startsWith("#"));
  if (!isAbsolute && !isRelative) return false;
  try {
    const parsed = isAbsolute ? new URL(rawUrl) : new URL(rawUrl, RELATIVE_URL_SENTINEL_ORIGIN);
    if (
      (parsed.username && !isRedactedToken(parsed.username)) ||
      (parsed.password && !isRedactedToken(parsed.password))
    ) {
      out.push({ path: currentPath, reason: "unredacted-url-userinfo" });
    }
    for (const [paramKey, paramVal] of parsed.searchParams) {
      if (isRedactedToken(paramVal)) continue;
      if (isSecretParamName(paramKey)) {
        out.push({ path: `${currentPath}?${paramKey}`, reason: `unredacted-secret-query:${paramKey}` });
      } else {
        for (const reason of matchStringSecretPatterns(paramVal)) {
          out.push({ path: `${currentPath}?${paramKey}`, reason });
        }
        if (decodedAssignmentEvidence(paramVal)) {
          out.push({ path: `${currentPath}?${paramKey}`, reason: "encoded-credential:percent" });
        }
      }
    }
    if (parsed.hash && parsed.hash.length > 1) {
      const frag = parsed.hash.slice(1);
      if (frag.includes("=")) {
        for (const [fragKey, fragVal] of new URLSearchParams(frag)) {
          if (isRedactedToken(fragVal)) continue;
          if (isSecretParamName(fragKey)) {
            out.push({ path: `${currentPath}#${fragKey}`, reason: `unredacted-secret-fragment:${fragKey}` });
          } else {
            for (const reason of matchStringSecretPatterns(fragVal)) {
              out.push({ path: `${currentPath}#${fragKey}`, reason });
            }
            if (decodedAssignmentEvidence(fragVal)) {
              out.push({ path: `${currentPath}#${fragKey}`, reason: "encoded-credential:percent" });
            }
          }
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

function scanInlineSecretParams(value: string, currentPath: string, out: SecretMatch[]): void {
  const seenKeys = new Set(out.map((m) => `${m.path}\0${m.reason}`));
  INLINE_SECRET_PARAM_RE.lastIndex = 0;
  for (const m of value.matchAll(INLINE_SECRET_PARAM_RE)) {
    const paramKey = m[2]!;
    const paramVal = m[3]!;
    if (!isRedactedToken(paramVal)) {
      const matchPath = `${currentPath}?${paramKey}`;
      const reason = `unredacted-secret-query:${paramKey}`;
      const dedup = `${matchPath}\0${reason}`;
      if (!seenKeys.has(dedup)) {
        seenKeys.add(dedup);
        out.push({ path: matchPath, reason });
      }
    }
  }
}

function scanHeaderValue(headerName: string, headerVal: unknown, childPath: string, out: SecretMatch[]): void {
  if (Array.isArray(headerVal)) {
    for (let i = 0; i < headerVal.length; i += 1) {
      scanHeaderValue(headerName, headerVal[i], `${childPath}[${i}]`, out);
    }
    return;
  }
  if (typeof headerVal !== "string" || isRedactedToken(headerVal)) return;
  if (isSecretHeaderName(headerName)) {
    out.push({ path: childPath, reason: `unredacted-secret-header:${headerName}` });
    return;
  }
  const parsedWhole = isUrlHeaderName(headerName) && scanUrlSecrets(headerVal, childPath, out);
  if (!parsedWhole) {
    INLINE_ABSOLUTE_URL_RE.lastIndex = 0;
    for (const m of headerVal.matchAll(INLINE_ABSOLUTE_URL_RE)) {
      scanUrlSecrets(m[0]!, childPath, out);
    }
  }
  scanInlineSecretParams(headerVal, childPath, out);
  for (const reason of matchStringSecretPatterns(headerVal)) {
    out.push({ path: childPath, reason });
  }
}

function scanSecretsInner(
  value: unknown,
  currentPath: string,
  out: SecretMatch[],
  seen: WeakSet<object>,
  inheritedSecretKey?: string,
  currentKey?: string,
): void {
  if (typeof value === "string") {
    if (isRedactedToken(value)) return;
    const patterns = matchStringSecretPatterns(value);
    for (const reason of patterns) {
      out.push({ path: currentPath, reason });
    }
    const sawEvmPrivateKey = hasEvmKeyContext(currentKey, inheritedSecretKey) && containsEvmPrivateKey(value);
    if (sawEvmPrivateKey) out.push({ path: currentPath, reason: "evm-private-key" });
    const parsedWhole = (Boolean(currentKey && URL_LIKE_KEY.test(currentKey)) || isRelativeUrlString(value))
      && scanUrlSecrets(value, currentPath, out);
    if (!parsedWhole) {
      INLINE_ABSOLUTE_URL_RE.lastIndex = 0;
      for (const m of value.matchAll(INLINE_ABSOLUTE_URL_RE)) {
        scanUrlSecrets(m[0]!, currentPath, out);
      }
    }
    scanInlineSecretParams(value, currentPath, out);
    if (patterns.length === 0 && !sawEvmPrivateKey && inheritedSecretKey !== undefined) {
      out.push({ path: currentPath, reason: `unredacted-secret-field:${inheritedSecretKey}` });
    }
    return;
  }
  if (typeof value === "number" || typeof value === "bigint") {
    if (inheritedSecretKey !== undefined) {
      out.push({ path: currentPath, reason: `unredacted-secret-field:${inheritedSecretKey}` });
    }
    return;
  }
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (hasSolanaKeypairContext(currentKey, inheritedSecretKey) && isSolanaKeypairBytes(value)) {
        out.push({ path: currentPath, reason: "solana-keypair-bytes" });
        return;
      }
      for (let i = 0; i < value.length; i += 1) {
        scanSecretsInner(value[i], `${currentPath}[${i}]`, out, seen, inheritedSecretKey, currentKey);
      }
      return;
    }

    if (isShapeNodeLike(value)) return;
    if (isResponseShapeLike(value)) {
      const contentType = (value as Record<string, unknown>).contentType;
      if (typeof contentType === "string") {
        scanSecretsInner(contentType, `${currentPath}.contentType`, out, seen, inheritedSecretKey, "contentType");
      }
      return;
    }

    const rec = value as Record<string, unknown>;
    for (const [key, entry] of Object.entries(rec)) {
      const childPath = currentPath ? `${currentPath}.${key}` : key;
      if (inheritedSecretKey === undefined && key === "headers" && entry !== null && typeof entry === "object" && !Array.isArray(entry)) {
        for (const [headerName, headerVal] of Object.entries(entry as Record<string, unknown>)) {
          scanHeaderValue(headerName.toLowerCase(), headerVal, `${childPath}.${headerName}`, out);
        }
        continue;
      }
      const nextSecretKey = isSecretKeyName(key) ? key : inheritedSecretKey;
      scanSecretsInner(entry, childPath, out, seen, nextSecretKey, key);
    }
  } finally {
    seen.delete(value);
  }
}

/** Find all unredacted secrets in a string, header map, URL, or nested JSON structure. */
export function findSecrets(value: unknown, rootPath = "$"): readonly SecretMatch[] {
  const matches: SecretMatch[] = [];
  scanSecretsInner(value, rootPath, matches, new WeakSet<object>());
  return matches;
}

/** Assert that a value contains zero unredacted secrets; throws {@link SecretLeakError} otherwise. */
export function assertNoSecrets(value: unknown, context?: string): void {
  const matches = findSecrets(value);
  if (matches.length > 0) {
    throw new SecretLeakError(matches, context);
  }
}
