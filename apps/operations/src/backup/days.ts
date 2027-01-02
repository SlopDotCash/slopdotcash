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
  if (!Number.isSafeInteger(day)) return "";
  const date = new Date(day * dayMillis);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(date.getTime()) || year < 0 || year > 9999) return "";
  return `${padded(year, 4)}-${padded(date.getUTCMonth() + 1, 2)}-${padded(date.getUTCDate(), 2)}`;
}

/** @throws {never} */
export function dayNumber(text: string): number | undefined {
  const parts = shape.exec(text);
  if (parts === null) return undefined;
  const millis = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  const day = millis / dayMillis;
  return Number.isSafeInteger(day) && day >= 0 && dayText(day) === text ? day : undefined;
}

const instantShape = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u;

/** @throws {never} */
export function dayOfIso(iso: string): number | undefined {
  if (!instantShape.test(iso)) return undefined;
  const millis = Date.parse(iso);
  if (!Number.isFinite(millis) || millis < 0) return undefined;
  const canonical = iso.includes(".") ? iso : `${iso.slice(0, -1)}.000Z`;
  return new Date(millis).toISOString() === canonical ? dayOfMillis(millis) : undefined;
}
