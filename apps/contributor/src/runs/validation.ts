// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"; spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { isExactClientIdentifier, isExactClientVersion, isExactModelIdentifier, isExactProviderIdentifier } from "../client/identity/model.schema.ts";

export type TraceContentType = "text/plain" | "application/x-ndjson";

const sha256Pattern = /^[a-f0-9]{64}$/u;
const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u;
const repositoryPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const gitShaPattern = /^[a-f0-9]{40}$/u;
const idempotencyPattern = /^[A-Za-z0-9_-]{16,128}$/u;
const capabilityPattern = /^[A-Za-z0-9_-]{40,128}$/u;
const assertionPattern = /^[A-Za-z0-9._~-]{32,2048}$/u;
const digestPattern = /^sha-256=([a-f0-9]{64})$/u;
const httpsAddressPattern = /^https:\/\/[^/\\\s]/iu;
const contentTypes: ReadonlyArray<TraceContentType> = ["text/plain", "application/x-ndjson"];

/** @throws {never} */
export function validIdentifier(value: unknown): value is string {
  return typeof value === "string" && identifierPattern.test(value);
}

/** @throws {never} */
export function validRepository(value: unknown): value is string {
  if (typeof value !== "string" || !repositoryPattern.test(value)) return false;
  const [owner, repo] = value.split("/");
  return owner !== "." && owner !== ".." && repo !== "." && repo !== "..";
}

/** @throws {never} */
export function validGitSha(value: unknown): value is string {
  return typeof value === "string" && gitShaPattern.test(value);
}

/** @throws {never} */
export function validSha256(value: unknown): value is string {
  return typeof value === "string" && sha256Pattern.test(value);
}

/** @throws {never} */
export function validIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && idempotencyPattern.test(value);
}

/** @throws {never} */
export function validCapability(value: string): boolean {
  return capabilityPattern.test(value);
}

/** @throws {never} */
export function validAssertion(value: string): boolean {
  return assertionPattern.test(value);
}

/** @throws {never} */
export function validIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|[+-]00:00)$/u.exec(value);
  const fraction = match?.[2] ?? "";
  if (match === null || /[^0]/u.test(fraction.slice(3))) return false;
  const canonical = `${match[1] ?? ""}.${fraction.padEnd(3, "0").slice(0, 3)}Z`;
  const milliseconds = Date.parse(canonical);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === canonical;
}

/** @throws {never} */
export function validGithubUrl(value: unknown): value is string {
  if (typeof value !== "string" || !httpsAddressPattern.test(value) || !URL.canParse(value)) return false;
  const authority = value.replace(/[\t\n\r]/gu, "").replace(/^[^:]*:[/\\]*/u, "").split(/[/?#\\]/u, 1)[0] ?? "";
  if (authority.includes("@")) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "github.com" && url.username === "" && url.password === "" && url.port === "";
}

/** @throws {never} */
export function traceContentType(value: string): TraceContentType | undefined {
  const base = (value.split(";", 1)[0] ?? "").trim().toLowerCase();
  return contentTypes.find((type) => type === base);
}

/** @throws {never} */
export function declaredDigest(value: string | undefined): string | undefined {
  return digestPattern.exec(value ?? "")?.[1];
}

/** @throws {never} */
export function exactProvider(value: unknown): value is string {
  return isExactProviderIdentifier(value);
}

/** @throws {never} */
export function exactModel(value: unknown): value is string {
  return isExactModelIdentifier(value);
}

/** @throws {never} */
export function exactClient(value: unknown): value is string {
  return isExactClientIdentifier(value);
}

/** @throws {never} */
export function exactClientVersion(value: unknown): value is string {
  return isExactClientVersion(value);
}
