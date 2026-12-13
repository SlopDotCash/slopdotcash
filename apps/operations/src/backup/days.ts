// spec/operations/backup.md, "One cycle copies an ordered verified prefix and completes one manifest"
const dayMillis = 86_400_000;
const shape = /^(\d{4})-(\d{2})-(\d{2})$/u;

function padded(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

/** @throws {never} */
export function dayOfMillis(millis: number): number {
  return Math.floor(millis / dayMillis);
}

/** @throws {never} */
export function dayText(day: number): string {
  const date = new Date(day * dayMillis);
  return `${padded(date.getUTCFullYear(), 4)}-${padded(date.getUTCMonth() + 1, 2)}-${padded(date.getUTCDate(), 2)}`;
}

/** @throws {never} */
export function dayNumber(text: string): number | undefined {
  const parts = shape.exec(text);
  if (parts === null) return undefined;
  const millis = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  const day = millis / dayMillis;
  return Number.isSafeInteger(day) && day > 0 && dayText(day) === text ? day : undefined;
}

const instantShape = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d{3})?Z$/u;

/** @throws {never} */
export function dayOfIso(iso: string): number | undefined {
  // Date.parse rolls impossible dates over (2026-02-30 -> Mar 2) and accepts
  // offsets/non-ISO text, silently moving retention/prune to another day
  // instead of the callers' fail-closed refusal. Stored values are canonical
  // UTC instants (toISOString / strftime %fZ), so require that exact shape
  // and a round-trip, like dayNumber above.
  const parts = instantShape.exec(iso);
  if (parts === null) return undefined;
  const canonical = `${parts[1]}${parts[2] ?? ".000"}Z`;
  const millis = Date.parse(canonical);
  return Number.isFinite(millis) && millis > 0 && new Date(millis).toISOString() === canonical
    ? dayOfMillis(millis)
    : undefined;
}
