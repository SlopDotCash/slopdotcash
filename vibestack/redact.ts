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

function redactPatternMatches(text: string): string {
  let out = redactJsonSpans(text);
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    out = out.replace(pattern.regex, REDACTED);
  }
  return out;
}

function redactParamString(raw: string): string {
  if (!raw) return raw;
  if (!raw.includes("=")) return redactPatternMatches(raw);
  const next = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(raw)) {
    if (isSecretParamName(k)) {
      next.append(k, v === "" ? "" : REDACTED);
    } else {
      next.append(k, redactPatternMatches(v));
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
          nextParams.append(key, redactPatternMatches(value));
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

/*
 * Credential-bearing containers: the walkers above only understood plain
 * objects, arrays and strings, so a credential carried by any other
 * container leaked or was silently destroyed -- Map/Set/URL/Headers/
 * FormData/Error/Date collapsed to {}, typed-array bytes were copied out
 * as a numeric object, a secret used as an object key survived verbatim,
 * a stringified JSON payload was never opened, and a toJSON() method
 * resurrected the secret at JSON.stringify time. One adapter table
 * teaches both walkers every container shape, and one evidence predicate
 * judges decoded/opaque text, so redaction and detection agree and
 * benign containers keep their type and contents.
 */

const EVIDENCE_ASSIGNMENT_RE =
  /["']?([A-Za-z][A-Za-z0-9_-]{1,63})["']?\s*[:=]\s*["']?([^\s"',;\]}]{4,})/g;

const EVIDENCE_DESCRIPTOR_VALUES = new Set([
  "required",
  "optional",
  "true",
  "false",
  "string",
  "number",
  "boolean",
  "none",
  "null",
  "undefined",
  "missing",
  "empty",
  "example",
  "placeholder",
  "redacted",
  "[redacted]",
]);

function isEvidenceAssignment(key: string, value: string): boolean {
  if (!isSecretKeyName(key)) return false;
  if (isRedactedToken(value)) return false;
  if (EVIDENCE_DESCRIPTOR_VALUES.has(value.toLowerCase())) return false;
  if (/^\[?REDACTED\]?$/.test(value)) return false;
  if (/^(?:process\.env\.|\$\{|\$[A-Za-z_]|<[^>]*>|\{\{)/.test(value)) return false;
  return true;
}

/** Whether opaque/decoded text carries credential evidence (known shape, secret assignment, or stringified secret JSON). */
function hasCredentialEvidence(text: string): boolean {
  if (!text) return false;
  if (matchStringSecretPatterns(text).length > 0) return true;
  EVIDENCE_ASSIGNMENT_RE.lastIndex = 0;
  for (const m of text.matchAll(EVIDENCE_ASSIGNMENT_RE)) {
    if (isEvidenceAssignment(m[1]!, m[2]!)) return true;
  }
  return false;
}

/** Scrub credential evidence from opaque text (error messages/stacks, secret-bearing keys). */
function scrubCredentialEvidence(text: string): string {
  const scrubbed = redactStringSecrets(text);
  EVIDENCE_ASSIGNMENT_RE.lastIndex = 0;
  return scrubbed.replace(EVIDENCE_ASSIGNMENT_RE, (full, key: string, value: string) =>
    isEvidenceAssignment(key, value) ? full.replace(value, REDACTED) : full,
  );
}

/** A key that itself carries a credential value (not merely a credential field name like `api_key`). */
function isSecretBearingKey(key: string): boolean {
  return hasCredentialEvidence(key) || redactStringSecrets(key) !== key;
}

function uniqueRedactedKey(used: Set<string>): string {
  if (!used.has(REDACTED)) {
    used.add(REDACTED);
    return REDACTED;
  }
  for (let i = 2; ; i += 1) {
    const candidate = `${REDACTED}#${i}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}

interface JsonSpan {
  readonly start: number;
  readonly end: number;
  readonly parsed: object;
}

const MAX_JSON_SPAN_ATTEMPTS = 24;
const MAX_JSON_SPAN_LENGTH = 262144;

function balancedJsonEnd(text: string, start: number): number {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

/** Balanced {...}/[...] spans in free text that actually parse as JSON objects/arrays (bounded attempts and size). */
function findJsonSpans(text: string): JsonSpan[] {
  const spans: JsonSpan[] = [];
  if (!text.includes("{") && !text.includes("[")) return spans;
  let attempts = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== "{" && ch !== "[") continue;
    if (attempts >= MAX_JSON_SPAN_ATTEMPTS) break;
    attempts += 1;
    const end = balancedJsonEnd(text, i);
    if (end < 0 || end - i + 1 > MAX_JSON_SPAN_LENGTH) continue;
    try {
      const parsed: unknown = JSON.parse(text.slice(i, end + 1));
      if (parsed !== null && typeof parsed === "object") {
        spans.push({ start: i, end, parsed });
        i = end;
      }
    } catch {
      // Not JSON (prose braces, JS literal, template) -- leave byte-identical.
    }
  }
  return spans;
}

// JSON.parse keeps only the last of duplicate keys, so a span like
// {"api_key":"<secret>","api_key":"[REDACTED]"} parses clean while its
// original bytes still carry the first secret. A span repeating a key is
// never byte-preserved: it is re-serialized from the redacted parse, and
// the scanner flags it when that re-serialization differs.
function jsonSpanHasDuplicateKeys(raw: string): boolean {
  const seen = new Set<string>();
  for (const m of raw.matchAll(/"((?:[^"\\]|\\.)*)"\s*:/g)) {
    let key = m[1]!;
    try {
      key = JSON.parse(`"${key}"`) as string;
    } catch {
      // Keep the raw spelling; duplicates of it still count.
    }
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

function redactJsonSpans(text: string): string {
  const spans = findJsonSpans(text);
  if (spans.length === 0) return text;
  let out = "";
  let cursor = 0;
  for (const span of spans) {
    out += text.slice(cursor, span.start);
    const redacted = redactValueInner(span.parsed, new WeakSet<object>());
    // Benign JSON stays byte-identical (spacing and key order included);
    // only a span that actually held a secret is re-serialized.
    const raw = text.slice(span.start, span.end + 1);
    out +=
      JSON.stringify(redacted) === JSON.stringify(span.parsed) && !jsonSpanHasDuplicateKeys(raw)
        ? raw
        : JSON.stringify(redacted);
    cursor = span.end + 1;
  }
  return out + text.slice(cursor);
}

function jsonSpanHasSecret(text: string): boolean {
  for (const span of findJsonSpans(text)) {
    const inner: SecretMatch[] = [];
    scanSecretsInner(span.parsed, "$json", inner, new WeakSet<object>());
    if (inner.length > 0) return true;
    const raw = text.slice(span.start, span.end + 1);
    if (jsonSpanHasDuplicateKeys(raw)) {
      // The parse dropped every duplicate but the last; flag the span when
      // a dropped occurrence carried a secret field or credential shape.
      for (const pattern of SECRET_VALUE_PATTERNS) {
        pattern.regex.lastIndex = 0;
        if (pattern.regex.test(raw)) return true;
      }
      for (const m of raw.matchAll(/"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
        let key = m[1]!;
        try {
          key = JSON.parse(`"${key}"`) as string;
        } catch {
          // Raw spelling is enough for the field-name check.
        }
        if (isSecretKeyName(key) && m[2] !== "" && m[2] !== REDACTED) return true;
      }
    }
  }
  return false;
}

function globalConstructor(name: string): (new (...args: never[]) => object) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[name];
  return typeof ctor === "function" ? (ctor as new (...args: never[]) => object) : undefined;
}

function isInstanceOfGlobal(value: object, name: string): boolean {
  const ctor = globalConstructor(name);
  return ctor !== undefined && value instanceof ctor;
}

interface EntriesLike {
  entries(): Iterable<readonly [string, unknown]>;
  append(name: string, value: string): void;
}

function decodeBytesText(bytes: Uint8Array): string | undefined {
  if (bytes.length < 4 || bytes.length > 1048576) return undefined;
  const Decoder = globalConstructor("TextDecoder") as unknown as
    | (new (label?: string, options?: { fatal?: boolean }) => { decode(input: Uint8Array): string })
    | undefined;
  if (!Decoder) return undefined;
  let text: string;
  const utf16Like =
    bytes.length % 2 === 0 &&
    bytes.length >= 8 &&
    [...bytes].filter((b, i) => i % 2 === 1 && b === 0).length >= bytes.length / 4;
  try {
    text = new Decoder(utf16Like ? "utf-16le" : "utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  if (text.length < 4) return undefined;
  let printable = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === "\t" || ch === "\n" || ch === "\r" || (code >= 0x20 && code !== 0x7f)) printable += 1;
  }
  return printable / text.length >= 0.95 ? text : undefined;
}

function encodeRedactedBytes(): Uint8Array {
  const Encoder = globalConstructor("TextEncoder") as unknown as (new () => { encode(input: string): Uint8Array }) | undefined;
  return Encoder ? new Encoder().encode(REDACTED) : new Uint8Array([...REDACTED].map((c) => c.charCodeAt(0)));
}

function bytesCarryCredential(bytes: Uint8Array, currentKey?: string): boolean {
  const text = decodeBytesText(bytes);
  if (text === undefined) return false;
  if (hasCredentialEvidence(text)) return true;
  return hasEvmKeyContext(currentKey) && containsEvmPrivateKey(text);
}

function isByteArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length >= 6 &&
    value.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 255)
  );
}

function byteArrayCarriesCredential(value: number[], currentKey?: string): boolean {
  return bytesCarryCredential(new Uint8Array(value), currentKey);
}

const SERIALIZED_BUFFER_TYPES = new Set(["Buffer", "Uint8Array"]);

/** Node-style serialized bytes: { type: "Buffer", data: [...] }. */
function serializedBufferBytes(value: Record<string, unknown>): number[] | undefined {
  const keys = Object.keys(value);
  if (keys.length !== 2 || typeof value.type !== "string" || !SERIALIZED_BUFFER_TYPES.has(value.type)) {
    return undefined;
  }
  return isByteArray(value.data) ? value.data : undefined;
}

interface ContainerContext {
  readonly seen: WeakSet<object>;
  readonly inheritedSecretKey?: string;
  readonly currentKey?: string;
}

interface ContainerAdapter {
  readonly kind: string;
  readonly test: (value: object) => boolean;
  readonly redact: (value: object, ctx: ContainerContext) => unknown;
  readonly scan: (value: object, path: string, out: SecretMatch[], ctx: ContainerContext) => void;
}

function scanEntriesLike(
  value: object,
  path: string,
  out: SecretMatch[],
  kind: string,
): void {
  for (const [name, entry] of (value as EntriesLike).entries()) {
    if (typeof entry !== "string" || isRedactedToken(entry)) continue;
    if (isSecretParamName(name)) {
      out.push({ path: `${path}.${name}`, reason: `unredacted-secret-${kind}:${name}` });
    } else {
      for (const reason of matchStringSecretPatterns(entry)) {
        out.push({ path: `${path}.${name}`, reason });
      }
      if (hasCredentialEvidence(entry)) {
        out.push({ path: `${path}.${name}`, reason: `unredacted-secret-${kind}:${name}` });
      }
    }
  }
}

const CONTAINER_ADAPTERS: readonly ContainerAdapter[] = [
  {
    kind: "map",
    test: (value) => value instanceof Map,
    redact: (value, ctx) => {
      const out = new Map<unknown, unknown>();
      const used = new Set<string>();
      for (const [k, v] of value as Map<unknown, unknown>) {
        let newKey: unknown;
        if (typeof k === "string") {
          newKey = isSecretBearingKey(k) ? uniqueRedactedKey(used) : k;
          used.add(newKey as string);
        } else {
          newKey = redactValueInner(k, ctx.seen, undefined, undefined);
        }
        const secretKey =
          typeof k === "string" && isSecretKeyName(k) ? k : ctx.inheritedSecretKey;
        out.set(newKey, redactValueInner(v, ctx.seen, secretKey, typeof k === "string" ? k : undefined));
      }
      return out;
    },
    scan: (value, path, out, ctx) => {
      for (const [k, v] of value as Map<unknown, unknown>) {
        if (typeof k === "string" && isSecretBearingKey(k)) {
          out.push({ path: `${path}.[key]`, reason: "unredacted-secret-key" });
        }
        if (k !== null && typeof k === "object") {
          scanSecretsInner(k, `${path}.[key]`, out, ctx.seen, undefined, undefined);
        }
        const secretKey =
          typeof k === "string" && isSecretKeyName(k) ? k : ctx.inheritedSecretKey;
        scanSecretsInner(
          v,
          typeof k === "string" && !isSecretBearingKey(k) ? `${path}.${k}` : `${path}.[value]`,
          out,
          ctx.seen,
          secretKey,
          typeof k === "string" ? k : undefined,
        );
      }
    },
  },
  {
    kind: "set",
    test: (value) => value instanceof Set,
    redact: (value, ctx) => {
      const out = new Set<unknown>();
      for (const item of value as Set<unknown>) {
        out.add(redactValueInner(item, ctx.seen, ctx.inheritedSecretKey, ctx.currentKey));
      }
      return out;
    },
    scan: (value, path, out, ctx) => {
      let i = 0;
      for (const item of value as Set<unknown>) {
        scanSecretsInner(item, `${path}[${i}]`, out, ctx.seen, ctx.inheritedSecretKey, ctx.currentKey);
        i += 1;
      }
    },
  },
  {
    kind: "url",
    test: (value) => value instanceof URL,
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const cleaned = redactUrl((value as URL).href);
      try {
        return new URL(cleaned);
      } catch {
        return cleaned;
      }
    },
    scan: (value, path, out, ctx) => {
      const href = (value as URL).href;
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
        return;
      }
      scanUrlSecrets(href, path, out);
      // Path-carried token shapes are not covered by scanUrlSecrets;
      // userinfo/query/fragment already are (and a redacted userinfo
      // would otherwise re-match the url-userinfo shape).
      for (const reason of matchStringSecretPatterns((value as URL).pathname)) {
        if (!out.some((m) => m.path === path && m.reason === reason)) out.push({ path, reason });
      }
    },
  },
  {
    kind: "url-search-params",
    test: (value) => value instanceof URLSearchParams,
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const out = new URLSearchParams();
      for (const [name, entry] of value as URLSearchParams) {
        out.append(
          isSecretBearingKey(name) ? REDACTED : name,
          isSecretParamName(name) ? (entry === "" ? "" : REDACTED) : redactStringSecrets(entry),
        );
      }
      return out;
    },
    scan: (value, path, out, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
        return;
      }
      scanEntriesLike(value, path, out, "param");
    },
  },
  {
    kind: "headers",
    test: (value) => isInstanceOfGlobal(value, "Headers"),
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const record: Record<string, string> = {};
      for (const [name, entry] of (value as EntriesLike).entries()) {
        if (typeof entry === "string") record[name] = entry;
      }
      const HeadersCtor = globalConstructor("Headers") as unknown as
        | (new (init: Record<string, string>) => object)
        | undefined;
      const cleaned = redactHeaders(record);
      return HeadersCtor ? new HeadersCtor(cleaned) : cleaned;
    },
    scan: (value, path, out, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
        return;
      }
      for (const [name, entry] of (value as EntriesLike).entries()) {
        scanHeaderValue(name.toLowerCase(), entry, `${path}.${name}`, out);
      }
    },
  },
  {
    kind: "form-data",
    test: (value) => isInstanceOfGlobal(value, "FormData"),
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const FormDataCtor = globalConstructor("FormData") as unknown as (new () => EntriesLike) | undefined;
      if (!FormDataCtor) return REDACTED;
      const out = new FormDataCtor();
      for (const [name, entry] of (value as EntriesLike).entries()) {
        const secretField = isSecretKeyName(name) || isSecretParamName(name);
        const cleanName = isSecretBearingKey(name) ? REDACTED : name;
        if (typeof entry === "string") {
          out.append(cleanName, secretField ? (entry === "" ? "" : REDACTED) : redactStringSecrets(entry));
        } else {
          // A file/blob part cannot be read synchronously, so its contents
          // are uninspectable here: credential text inside an upload under
          // a benign field name would otherwise survive both walkers.
          // Replace the part with the redaction marker (as for a secret
          // field) and let the scanner flag the original the same way, so
          // the redacted form scans clean.
          out.append(cleanName, REDACTED);
        }
      }
      return out;
    },
    scan: (value, path, out, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
        return;
      }
      for (const [name, entry] of (value as EntriesLike).entries()) {
        if (isSecretBearingKey(name)) {
          out.push({ path: `${path}.[key]`, reason: "unredacted-secret-key" });
        }
        if (typeof entry === "string") {
          if (isRedactedToken(entry)) continue;
          if (isSecretKeyName(name) || isSecretParamName(name)) {
            out.push({ path: `${path}.${name}`, reason: `unredacted-secret-field:${name}` });
          } else if (hasCredentialEvidence(entry)) {
            out.push({ path: `${path}.${name}`, reason: "unredacted-secret-form-value" });
          }
        } else if (isSecretKeyName(name) || isSecretParamName(name)) {
          out.push({ path: `${path}.${name}`, reason: `unredacted-secret-field:${name}` });
        } else {
          // Uninspectable file/blob contents: redaction replaces the part,
          // so detection flags it too rather than reporting clean.
          out.push({ path: `${path}.${name}`, reason: "unredacted-secret-form-file" });
        }
      }
    },
  },
  {
    kind: "error",
    test: (value) => value instanceof Error,
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const err = value as Error & { cause?: unknown };
      const out = new Error(scrubCredentialEvidence(err.message)) as Error & { cause?: unknown };
      out.name = scrubCredentialEvidence(err.name);
      if (typeof err.stack === "string") out.stack = scrubCredentialEvidence(err.stack);
      if ("cause" in err) out.cause = redactValueInner(err.cause, ctx.seen, undefined, "cause");
      for (const [key, entry] of Object.entries(err as unknown as Record<string, unknown>)) {
        if (key === "message" || key === "name" || key === "stack" || key === "cause") continue;
        if (FORBIDDEN_KEYS.has(key)) continue;
        const cleanKey = isSecretBearingKey(key) ? REDACTED : key;
        (out as unknown as Record<string, unknown>)[cleanKey] = redactValueInner(
          entry,
          ctx.seen,
          isSecretKeyName(key) ? key : undefined,
          key,
        );
      }
      return out;
    },
    scan: (value, path, out, ctx) => {
      const err = value as Error & { cause?: unknown };
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
        return;
      }
      if (hasCredentialEvidence(err.message) || (typeof err.stack === "string" && hasCredentialEvidence(err.stack))) {
        out.push({ path, reason: "unredacted-secret-error" });
      }
      if ("cause" in err) scanSecretsInner(err.cause, `${path}.cause`, out, ctx.seen, undefined, "cause");
      for (const [key, entry] of Object.entries(err as unknown as Record<string, unknown>)) {
        if (key === "message" || key === "name" || key === "stack" || key === "cause") continue;
        scanSecretsInner(entry, `${path}.${key}`, out, ctx.seen, isSecretKeyName(key) ? key : undefined, key);
      }
    },
  },
  {
    kind: "date",
    test: (value) => value instanceof Date,
    redact: (value, ctx) =>
      ctx.inheritedSecretKey !== undefined ? REDACTED : new Date((value as Date).getTime()),
    scan: (value, path, out, ctx) => {
      void value;
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
      }
    },
  },
  {
    kind: "regexp",
    test: (value) => value instanceof RegExp,
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const re = value as RegExp;
      if (hasCredentialEvidence(re.source)) return new RegExp(REDACTED, re.flags);
      const copy = new RegExp(re.source, re.flags);
      copy.lastIndex = re.lastIndex;
      return copy;
    },
    scan: (value, path, out, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
      } else if (hasCredentialEvidence((value as RegExp).source)) {
        out.push({ path, reason: "unredacted-secret-regexp" });
      }
    },
  },
  {
    kind: "typed-array",
    test: (value) => ArrayBuffer.isView(value),
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const view = value as ArrayBufferView;
      const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
      if (bytesCarryCredential(bytes, ctx.currentKey)) {
        const redacted = encodeRedactedBytes();
        if (value instanceof DataView) return new DataView(redacted.buffer as ArrayBuffer);
        if (value instanceof Uint8Array) {
          const ctor = value.constructor as { from?: (input: Uint8Array) => unknown };
          return typeof ctor.from === "function" ? ctor.from(redacted) : new Uint8Array(redacted);
        }
        return new Uint8Array(redacted);
      }
      if (value instanceof DataView) return new DataView(bytes.slice().buffer as ArrayBuffer);
      return (value as Uint8Array).slice();
    },
    scan: (value, path, out, ctx) => {
      const view = value as ArrayBufferView;
      const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
      } else if (bytesCarryCredential(bytes, ctx.currentKey)) {
        out.push({ path, reason: "unredacted-secret-bytes" });
      }
    },
  },
  {
    kind: "array-buffer",
    test: (value) =>
      value instanceof ArrayBuffer || isInstanceOfGlobal(value, "SharedArrayBuffer"),
    redact: (value, ctx) => {
      if (ctx.inheritedSecretKey !== undefined) return REDACTED;
      const bytes = new Uint8Array(value as ArrayBuffer);
      if (bytesCarryCredential(bytes, ctx.currentKey)) {
        return encodeRedactedBytes().buffer as ArrayBuffer;
      }
      return (value as ArrayBuffer).slice(0);
    },
    scan: (value, path, out, ctx) => {
      const bytes = new Uint8Array(value as ArrayBuffer);
      if (ctx.inheritedSecretKey !== undefined) {
        out.push({ path, reason: `unredacted-secret-field:${ctx.inheritedSecretKey}` });
      } else if (bytesCarryCredential(bytes, ctx.currentKey)) {
        out.push({ path, reason: "unredacted-secret-bytes" });
      }
    },
  },
];

function containerAdapterFor(value: object): ContainerAdapter | undefined {
  return CONTAINER_ADAPTERS.find((adapter) => adapter.test(value));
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
    const adapter = containerAdapterFor(value);
    if (adapter) {
      return adapter.redact(value, { seen, inheritedSecretKey, currentKey });
    }
    if (Array.isArray(value)) {
      if (hasSolanaKeypairContext(currentKey, inheritedSecretKey) && isSolanaKeypairBytes(value)) {
        return REDACTED;
      }
      if (
        inheritedSecretKey === undefined &&
        isByteArray(value) &&
        byteArrayCarriesCredential(value, currentKey)
      ) {
        return REDACTED;
      }
      return value.map((item) => redactValueInner(item, seen, inheritedSecretKey, currentKey));
    }
    const serializedBytes = serializedBufferBytes(value as Record<string, unknown>);
    if (serializedBytes !== undefined && inheritedSecretKey === undefined) {
      if (byteArrayCarriesCredential(serializedBytes, currentKey)) {
        return { type: (value as Record<string, unknown>).type, data: [...encodeRedactedBytes()] };
      }
      return { type: (value as Record<string, unknown>).type, data: [...serializedBytes] };
    }

    const out: Record<string, unknown> = {};
    const usedKeys = new Set<string>();
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      // A toJSON() hook would resurrect the original secret at
      // JSON.stringify time, bypassing every redacted field; drop it so
      // serialization sees only the redacted clone.
      if (key === "toJSON" && typeof entry === "function") continue;
      const cleanKey = isSecretBearingKey(key) ? uniqueRedactedKey(usedKeys) : key;
      usedKeys.add(cleanKey);
      if (
        inheritedSecretKey === undefined &&
        key === "headers" &&
        entry !== null &&
        typeof entry === "object" &&
        !Array.isArray(entry)
      ) {
        out[cleanKey] = redactHeadersObject(entry as Record<string, unknown>, seen);
        continue;
      }
      const secretKey = isSecretKeyName(key) ? key : inheritedSecretKey;
      if (secretKey !== undefined) {
        if (typeof entry === "string") {
          out[cleanKey] = entry.length === 0 ? "" : REDACTED;
        } else if (entry !== null && typeof entry === "object") {
          out[cleanKey] = redactValueInner(entry, seen, secretKey, key);
        } else if (typeof entry === "number" || typeof entry === "bigint") {
          out[cleanKey] = REDACTED;
        } else {
          out[cleanKey] = entry;
        }
      } else {
        out[cleanKey] = redactValueInner(entry, seen, undefined, key);
      }
    }
    // Symbol-keyed and non-enumerable data properties are invisible to
    // Object.entries; preserve them, redacted, instead of dropping or
    // leaking them.
    const enumerableKeys = new Set(Object.keys(value as Record<string, unknown>));
    for (const key of Reflect.ownKeys(value as Record<string, unknown>)) {
      if (typeof key === "string" && (enumerableKeys.has(key) || FORBIDDEN_KEYS.has(key))) continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor)) continue;
      if (key === "toJSON" && typeof descriptor.value === "function") continue;
      const keyName = typeof key === "string" ? key : (key.description ?? "");
      const secretKey = isSecretKeyName(keyName) ? keyName : inheritedSecretKey;
      const entry: unknown = descriptor.value;
      // The key itself can be the credential (a token used as a property
      // name), for symbol and non-enumerable keys just as for enumerable
      // ones; never copy such a key verbatim.
      const cleanKey: string | symbol = isSecretBearingKey(keyName)
        ? typeof key === "string"
          ? uniqueRedactedKey(usedKeys)
          : Symbol(REDACTED)
        : key;
      if (typeof cleanKey === "string") usedKeys.add(cleanKey);
      const redactedEntry =
        secretKey !== undefined && typeof entry === "string"
          ? entry.length === 0
            ? ""
            : REDACTED
          : redactValueInner(entry, seen, secretKey, keyName);
      Object.defineProperty(out, cleanKey, {
        value: redactedEntry,
        enumerable: descriptor.enumerable,
        writable: true,
        configurable: true,
      });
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
  if (jsonSpanHasSecret(text)) reasons.push("stringified-json-secret");
  for (const pattern of SECRET_VALUE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(text)) reasons.push(pattern.name);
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
    const adapter = containerAdapterFor(value);
    if (adapter) {
      adapter.scan(value, currentPath, out, { seen, inheritedSecretKey, currentKey });
      return;
    }
    if (Array.isArray(value)) {
      if (hasSolanaKeypairContext(currentKey, inheritedSecretKey) && isSolanaKeypairBytes(value)) {
        out.push({ path: currentPath, reason: "solana-keypair-bytes" });
        return;
      }
      if (
        inheritedSecretKey === undefined &&
        isByteArray(value) &&
        byteArrayCarriesCredential(value, currentKey)
      ) {
        out.push({ path: currentPath, reason: "unredacted-secret-bytes" });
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
    const serializedBytes = serializedBufferBytes(rec);
    if (serializedBytes !== undefined && inheritedSecretKey === undefined) {
      if (byteArrayCarriesCredential(serializedBytes, currentKey)) {
        out.push({ path: currentPath, reason: "unredacted-secret-bytes" });
      }
      return;
    }
    for (const [key, entry] of Object.entries(rec)) {
      const secretBearing = isSecretBearingKey(key);
      if (secretBearing) {
        out.push({ path: `${currentPath}.[key]`, reason: "unredacted-secret-key" });
      }
      const childPath = secretBearing
        ? `${currentPath}.[value]`
        : currentPath
          ? `${currentPath}.${key}`
          : key;
      if (key === "toJSON" && typeof entry === "function") {
        try {
          const produced: unknown = (entry as (key: string) => unknown).call(value, "");
          const before = out.length;
          scanSecretsInner(produced, `${currentPath}.toJSON()`, out, seen, undefined, undefined);
          if (
            out.length === before &&
            typeof produced === "string" &&
            hasCredentialEvidence(produced)
          ) {
            out.push({ path: `${currentPath}.toJSON()`, reason: "unredacted-secret-tojson" });
          }
        } catch {
          // A throwing toJSON cannot resurrect a secret through stringify.
        }
        continue;
      }
      if (inheritedSecretKey === undefined && key === "headers" && entry !== null && typeof entry === "object" && !Array.isArray(entry)) {
        for (const [headerName, headerVal] of Object.entries(entry as Record<string, unknown>)) {
          scanHeaderValue(headerName.toLowerCase(), headerVal, `${childPath}.${headerName}`, out);
        }
        continue;
      }
      const nextSecretKey = isSecretKeyName(key) ? key : inheritedSecretKey;
      scanSecretsInner(entry, childPath, out, seen, nextSecretKey, key);
    }
    const enumerableKeys = new Set(Object.keys(rec));
    for (const key of Reflect.ownKeys(rec)) {
      if (typeof key === "string" && enumerableKeys.has(key)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(rec, key);
      if (!descriptor || !("value" in descriptor)) continue;
      if (key === "toJSON" && typeof descriptor.value === "function") continue;
      const keyName = typeof key === "string" ? key : (key.description ?? "");
      const secretBearing = isSecretBearingKey(keyName);
      if (secretBearing) {
        out.push({ path: `${currentPath}.[key]`, reason: "unredacted-secret-key" });
      }
      const childPath = secretBearing
        ? `${currentPath}.[value]`
        : typeof key === "string"
          ? `${currentPath}.${key}`
          : `${currentPath}.[symbol:${keyName}]`;
      const nextSecretKey = isSecretKeyName(keyName) ? keyName : inheritedSecretKey;
      scanSecretsInner(descriptor.value, childPath, out, seen, nextSecretKey, keyName);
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
