// spec/frontend/recordPages.md, "An archived pool that was never approved awaits the owner's close-out unless it committed nothing"
function dayExists(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/u.exec(value);
  if (match === null || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return daysInMonth !== undefined && day >= 1 && day <= daysInMonth;
}

/** @throws {never} */
export function reviewStillOpen(iso: string | null, nowMs: number): boolean {
  return iso !== null && dayExists(iso) && Date.parse(iso) > nowMs;
}
