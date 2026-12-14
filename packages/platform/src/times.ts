// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
/** @throws {RangeError} */
export function isoFromMillis(millis: number): string {
  return new Date(millis).toISOString();
}

/** @throws {never} */
export function millisFromIso(iso: string): number {
  return Date.parse(iso);
}

const httpMonths: Readonly<Record<string, number>> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};
const imfFixdate = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/u;
const rfc850Date = /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{2})-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$/u;
const asctimeDate = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ([ \d]\d) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/u;

function httpDateMillis(year: number, month: number, day: number, hour: number, minute: number, second: number): number | undefined {
  if (hour > 23 || minute > 59 || second > 60) return undefined;
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  date.setUTCHours(hour, minute, Math.min(second, 59), 0);
  const roundTrips = date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day
    && date.getUTCHours() === hour && date.getUTCMinutes() === minute;
  return roundTrips ? date.getTime() + (second === 60 ? 1_000 : 0) : undefined;
}

export function retryAfterMillis(header: string | undefined, nowMillis: number = Date.now()): number | undefined {
  const value = header?.trim() ?? "";
  if (/^\d{1,9}$/u.test(value)) return Number(value) * 1_000;
  const imf = imfFixdate.exec(value);
  const rfc850 = imf === null ? rfc850Date.exec(value) : null;
  const asctime = imf === null && rfc850 === null ? asctimeDate.exec(value) : null;
  let at: number | undefined;
  if (imf !== null) {
    at = httpDateMillis(Number(imf[3]), httpMonths[imf[2]], Number(imf[1]), Number(imf[4]), Number(imf[5]), Number(imf[6]));
  } else if (rfc850 !== null) {
    const nowYear = new Date(nowMillis).getUTCFullYear();
    let year = Math.floor(nowYear / 100) * 100 + Number(rfc850[3]);
    if (year > nowYear + 50) year -= 100;
    at = httpDateMillis(year, httpMonths[rfc850[2]], Number(rfc850[1]), Number(rfc850[4]), Number(rfc850[5]), Number(rfc850[6]));
  } else if (asctime !== null) {
    at = httpDateMillis(Number(asctime[6]), httpMonths[asctime[1]], Number(asctime[2]), Number(asctime[3]), Number(asctime[4]), Number(asctime[5]));
  }
  return at === undefined ? undefined : Math.max(0, at - nowMillis);
}
