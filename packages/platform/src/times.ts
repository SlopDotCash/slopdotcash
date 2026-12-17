// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
/** @throws {RangeError} */
export function isoFromMillis(millis: number): string {
  return new Date(millis).toISOString();
}

/** @throws {never} */
export function millisFromIso(iso: string): number {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(iso) ? Date.parse(iso) : Number.NaN;
}
