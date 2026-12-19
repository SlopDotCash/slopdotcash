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

/**
 * Encrypted/sealed secret envelopes: ciphertext containers whose whole purpose
 * is holding secret material (vault files, encrypted keystores, sealed
 * cookies, JWE). Like a password hash, the ciphertext plus its KDF/IV/MAC
 * parameters enables offline attack, so the envelope is secret material even
 * though it is not plaintext. Public counterparts (PGP public/signed blocks,
 * age recipients, minisign public keys and signatures, certificates) and
 * prose naming the formats deliberately do not match.
 */
const ENCRYPTED_ENVELOPE_PATTERNS: readonly SecretPattern[] = [
  {
    name: "ansible-vault",
    regex: /\$ANSIBLE_VAULT;[\d.]+;[A-Z0-9]+(?:;[^\s;]+)?(?:[ \t]+[0-9a-fA-F]{32,}|\r?\n[ \t]*[0-9a-fA-F]{32,})(?:\r?\n[ \t]*[0-9a-fA-F]+)*/g,
  },
  {
    name: "sops-encrypted-value",
    regex: /ENC\[[A-Z][A-Z0-9_]*(?=[^\]]*,data:[A-Za-z0-9+/=_-]{8,})(?=[^\]]*,iv:[A-Za-z0-9+/=_-]{8,})(?=[^\]]*,tag:[A-Za-z0-9+/=_-]{8,})(?:,(?:data|iv|tag):[A-Za-z0-9+/=_-]{8,}|,type:[a-z]+)+\]/g,
  },
  { name: "hashicorp-transit-ciphertext", regex: /\bvault:v\d+:[A-Za-z0-9+/=_-]{16,}/g },
  {
    name: "age-encrypted-file",
    regex: /-----BEGIN AGE ENCRYPTED FILE-----(?:\r?\n(?:[A-Za-z0-9+/=]{8,}|[A-Za-z][A-Za-z0-9-]*: [^\n]*|-> [^\n]*| ))*(?:\r?\n-----END AGE ENCRYPTED FILE-----)?/g,
  },
  { name: "pgp-message", regex: /-----BEGIN PGP MESSAGE-----(?:\r?\n(?:[A-Za-z0-9+/=]{4,}|[A-Za-z][A-Za-z0-9-]*: [^\n]*| ))*(?:\r?\n-----END PGP MESSAGE-----)?/g },
  {
    name: "minisign-secret-key",
    regex: /untrusted comment: (?:minisign encrypted secret key|signify (?:encrypted )?secret key)[^\n]*\r?\n[A-Za-z0-9+/=]{40,}/g,
  },
  {
    name: "jwe-compact",
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])/g,
  },
  { name: "iron-sealed", regex: /\bFe26\.\d+(?:\*\*[A-Za-z0-9_-]{8,}){3,}(?:\*\*[A-Za-z0-9_-]*)*/g },
  { name: "laravel-encrypted-cookie", regex: /\beyJ(?:pdiI6|2YWx1ZSI6)[A-Za-z0-9+/=_-]{40,}/g },
  { name: "openssl-salted", regex: /\bU2FsdGVkX1[A-Za-z0-9+/=_-]{16,}/g },
  {
    name: "bitwarden-encrypted-string",
    regex: /\b(?:[0-7]\.[A-Za-z0-9+/=]{16,}\|[A-Za-z0-9+/=]{16,}(?:\|[A-Za-z0-9+/=]{16,})?|[347]\.[A-Za-z0-9+/=]{100,})/g,
  },
  {
    name: "encrypted-envelope-json",
    regex:
      /\{"iv"\s*:\s*"[A-Za-z0-9+/=]{16,}"\s*,\s*"value"\s*:\s*"[A-Za-z0-9+/=]{16,}"\s*,\s*"mac"\s*:\s*"[0-9a-fA-F]{32,}"(?:\s*,\s*"tag"\s*:\s*"[A-Za-z0-9+/=]*")?\s*\}/g,
  },
  {
    name: "encrypted-envelope-json",
    regex:
      /\{"data"\s*:\s*"[A-Za-z0-9+/=_-]{32,}"\s*,\s*"iv"\s*:\s*"[A-Za-z0-9+/=_-]{16,}"\s*,\s*"salt"\s*:\s*"[A-Za-z0-9+/=_-]{16,}"\s*\}/g,
  },
  {
    name: "encrypted-envelope-json",
    regex: /"ciphertext"\s*:\s*"[A-Za-z0-9+/=_-]{16,}"[^{}]{0,1000}?"(?:mac|tag)"\s*:\s*"[A-Za-z0-9+/=_-]{16,}"/g,
  },
];

const SECRET_VALUE_PATTERNS: readonly SecretPattern[] = [
  // Envelopes first: a JWE compact token starts with a JWT-shaped header, so
  // the jwt row would otherwise eat its first three segments and leave the
  // ciphertext and tag behind.
  ...ENCRYPTED_ENVELOPE_PATTERNS,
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

type EncryptedEnvelopeKind = "ethereum-keystore" | "jwe-json" | "laravel-encrypted" | "metamask-vault";

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function envelopeStringField(
  rec: Record<string, unknown>,
  key: string,
  minLength: number,
  charset: RegExp,
): boolean {
  const value = rec[key];
  return typeof value === "string" && value.length >= minLength && charset.test(value);
}

const HEX_FIELD_RE = /^[0-9a-fA-F]+$/;
const BASE64_FIELD_RE = /^[A-Za-z0-9+/=_-]+$/;

/**
 * Judge whether a payload object is an encrypted secret envelope (the object
 * forms of the string table above): an Ethereum keystore, a JWE JSON
 * serialization, a Laravel encrypted-cookie payload, or a MetaMask vault.
 * Lookalikes missing the MAC/tag, with short fields, or (for the vault, whose
 * member names are generic) with extra members are not envelopes.
 */
function encryptedEnvelopeKind(rec: Record<string, unknown>): EncryptedEnvelopeKind | undefined {
  const crypto = isRecordValue(rec.crypto) ? rec.crypto : isRecordValue(rec.Crypto) ? rec.Crypto : undefined;
  if (
    crypto &&
    envelopeStringField(crypto, "ciphertext", 32, HEX_FIELD_RE) &&
    envelopeStringField(crypto, "mac", 32, HEX_FIELD_RE) &&
    (typeof crypto.cipher === "string" || typeof crypto.kdf === "string")
  ) {
    return "ethereum-keystore";
  }
  if (
    envelopeStringField(rec, "ciphertext", 16, BASE64_FIELD_RE) &&
    envelopeStringField(rec, "tag", 16, BASE64_FIELD_RE) &&
    envelopeStringField(rec, "iv", 8, BASE64_FIELD_RE) &&
    (typeof rec.protected === "string" ||
      typeof rec.encrypted_key === "string" ||
      Array.isArray(rec.recipients) ||
      isRecordValue(rec.header))
  ) {
    return "jwe-json";
  }
  if (
    hasOnlyKeys(rec, ["iv", "value", "mac", "tag"]) &&
    envelopeStringField(rec, "iv", 16, BASE64_FIELD_RE) &&
    envelopeStringField(rec, "value", 16, BASE64_FIELD_RE) &&
    envelopeStringField(rec, "mac", 32, HEX_FIELD_RE)
  ) {
    return "laravel-encrypted";
  }
  if (
    hasOnlyKeys(rec, ["data", "iv", "salt"]) &&
    Object.keys(rec).length === 3 &&
    envelopeStringField(rec, "data", 32, BASE64_FIELD_RE) &&
    envelopeStringField(rec, "iv", 16, BASE64_FIELD_RE) &&
    envelopeStringField(rec, "salt", 16, BASE64_FIELD_RE)
  ) {
    return "metamask-vault";
  }
  return undefined;
}

/** Secret member names per envelope kind; identifying members (address, cipher, kdf, protected header) survive. */
const ENVELOPE_SECRET_FIELDS: Readonly<Record<EncryptedEnvelopeKind, ReadonlySet<string>>> = {
  "ethereum-keystore": new Set<string>(),
  "jwe-json": new Set(["encrypted_key", "iv", "ciphertext", "tag"]),
  "laravel-encrypted": new Set(["iv", "value", "mac", "tag"]),
  "metamask-vault": new Set(["data", "iv", "salt"]),
};

function isRedactedToken(value: string): boolean {
  if (value === REDACTED || value === "") return true;
  try {
    return decodeURIComponent(value) === REDACTED;
  } catch {
    return false;
  }
}

function redactPatternMatches(text: string): string {
  let out = text;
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

function redactKeystoreCrypto(
  crypto: Record<string, unknown>,
  seen: WeakSet<object>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(crypto)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if ((key === "ciphertext" || key === "mac") && typeof entry === "string") {
      out[key] = entry.length === 0 ? "" : REDACTED;
    } else if ((key === "cipherparams" || key === "kdfparams") && isRecordValue(entry)) {
      const params: Record<string, unknown> = {};
      for (const [paramKey, paramEntry] of Object.entries(entry)) {
        if (FORBIDDEN_KEYS.has(paramKey)) continue;
        if ((paramKey === "iv" || paramKey === "salt") && typeof paramEntry === "string") {
          params[paramKey] = paramEntry.length === 0 ? "" : REDACTED;
        } else {
          params[paramKey] = redactValueInner(paramEntry, seen, undefined, paramKey);
        }
      }
      out[key] = params;
    } else {
      out[key] = redactValueInner(entry, seen, undefined, key);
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

    const rec = value as Record<string, unknown>;
    const envelopeKind = inheritedSecretKey === undefined ? encryptedEnvelopeKind(rec) : undefined;
    const envelopeSecretFields = envelopeKind ? ENVELOPE_SECRET_FIELDS[envelopeKind] : undefined;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(rec)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (envelopeKind === "ethereum-keystore" && (key === "crypto" || key === "Crypto") && isRecordValue(entry)) {
        out[key] = redactKeystoreCrypto(entry, seen);
        continue;
      }
      if (envelopeKind === "jwe-json" && key === "recipients" && Array.isArray(entry)) {
        out[key] = entry.map((recipient) => {
          if (!isRecordValue(recipient)) return redactValueInner(recipient, seen, undefined, key);
          const copy: Record<string, unknown> = {};
          for (const [recipientKey, recipientEntry] of Object.entries(recipient)) {
            if (FORBIDDEN_KEYS.has(recipientKey)) continue;
            copy[recipientKey] =
              recipientKey === "encrypted_key" && typeof recipientEntry === "string"
                ? recipientEntry.length === 0
                  ? ""
                  : REDACTED
                : redactValueInner(recipientEntry, seen, undefined, recipientKey);
          }
          return copy;
        });
        continue;
      }
      if (envelopeSecretFields?.has(key) && typeof entry === "string") {
        out[key] = entry.length === 0 ? "" : REDACTED;
        continue;
      }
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
    if (pattern.regex.test(text) && !reasons.includes(pattern.name)) reasons.push(pattern.name);
  }
  // A JWE compact token's first three segments are JWT-shaped; report it once.
  if (reasons.includes("jwe-compact")) {
    return reasons.filter((reason) => reason !== "jwt");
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
    const envelopeKind = inheritedSecretKey === undefined ? encryptedEnvelopeKind(rec) : undefined;
    const envelopeSecretFields = envelopeKind ? ENVELOPE_SECRET_FIELDS[envelopeKind] : undefined;
    for (const [key, entry] of Object.entries(rec)) {
      const childPath = currentPath ? `${currentPath}.${key}` : key;
      if (envelopeKind === "ethereum-keystore" && (key === "crypto" || key === "Crypto") && isRecordValue(entry)) {
        for (const [cryptoKey, cryptoEntry] of Object.entries(entry)) {
          const cryptoPath = `${childPath}.${cryptoKey}`;
          if ((cryptoKey === "ciphertext" || cryptoKey === "mac") && typeof cryptoEntry === "string") {
            if (cryptoEntry.length > 0 && !isRedactedToken(cryptoEntry)) {
              out.push({ path: cryptoPath, reason: `encrypted-envelope:${envelopeKind}.${cryptoKey}` });
            }
          } else if ((cryptoKey === "cipherparams" || cryptoKey === "kdfparams") && isRecordValue(cryptoEntry)) {
            for (const [paramKey, paramEntry] of Object.entries(cryptoEntry)) {
              if ((paramKey === "iv" || paramKey === "salt") && typeof paramEntry === "string") {
                if (paramEntry.length > 0 && !isRedactedToken(paramEntry)) {
                  out.push({
                    path: `${cryptoPath}.${paramKey}`,
                    reason: `encrypted-envelope:${envelopeKind}.${cryptoKey}.${paramKey}`,
                  });
                }
              } else {
                scanSecretsInner(paramEntry, `${cryptoPath}.${paramKey}`, out, seen, undefined, paramKey);
              }
            }
          } else {
            scanSecretsInner(cryptoEntry, cryptoPath, out, seen, undefined, cryptoKey);
          }
        }
        continue;
      }
      if (envelopeKind === "jwe-json" && key === "recipients" && Array.isArray(entry)) {
        entry.forEach((recipient, index) => {
          if (!isRecordValue(recipient)) {
            scanSecretsInner(recipient, `${childPath}[${index}]`, out, seen, undefined, key);
            return;
          }
          for (const [recipientKey, recipientEntry] of Object.entries(recipient)) {
            const recipientPath = `${childPath}[${index}].${recipientKey}`;
            if (recipientKey === "encrypted_key" && typeof recipientEntry === "string") {
              if (recipientEntry.length > 0 && !isRedactedToken(recipientEntry)) {
                out.push({ path: recipientPath, reason: `encrypted-envelope:${envelopeKind}.recipients.encrypted_key` });
              }
            } else {
              scanSecretsInner(recipientEntry, recipientPath, out, seen, undefined, recipientKey);
            }
          }
        });
        continue;
      }
      if (envelopeSecretFields?.has(key) && typeof entry === "string") {
        if (entry.length > 0 && !isRedactedToken(entry)) {
          out.push({ path: childPath, reason: `encrypted-envelope:${envelopeKind}.${key}` });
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
