// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"; spec/security/program.md, "Receipt terms come only from the open published revision"
/** @throws {RangeError} */
export function isoFromMillis(millis: number): string {
  return new Date(millis).toISOString();
}

/** @throws {never} */
export function millisFromIso(iso: string): number {
  return Date.parse(iso);
}

export const exactUtcPattern = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}Z$/u;

/** @throws {never} */
export function exactUtcMillis(value: unknown): number | undefined {
  if (typeof value !== "string" || !exactUtcPattern.test(value)) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString() === value ? millis : undefined;
}
