// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { formatBaseUnits, MAX_BASE_UNITS } from "@repo/settlement/kernels/amounts";

const stableDecimals = 6;
const decimalPattern = /^(?<whole>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?<fraction>\d{1,6}))?$/u;
const minorPattern = /^(?:0|[1-9][0-9]*)$/u;

function parseMinor(minor: string): bigint | undefined {
  return minorPattern.test(minor) ? BigInt(minor) : undefined;
}

export function formatMinorAsset(minor: string, asset: string): string {
  const parsed = parseMinor(minor);
  return parsed === undefined ? `${minor} ${asset}` : `${formatBaseUnits({ value: parsed, decimals: stableDecimals })} ${asset}`;
}

export function formatMinorInput(minor: string): string {
  const parsed = parseMinor(minor);
  return parsed === undefined ? "" : formatBaseUnits({ value: parsed, decimals: stableDecimals }).replaceAll(",", "");
}

export function parseStableDisplayToMinor(raw: string): string | undefined {
  const trimmed = raw.trim();
  const matched = decimalPattern.exec(trimmed);
  if (matched?.groups === undefined) return undefined;
  const whole = (matched.groups.whole ?? "").replaceAll(",", "").replace(/^0+(?=\d)/u, "");
  const fraction = (matched.groups.fraction ?? "").padEnd(stableDecimals, "0");
  // MAX_BASE_UNITS is u128, so a whole part past 33 significant
  // digits cannot fit; refuse before converting a huge digit
  // string to BigInt.
  if (whole.length > 33) return undefined;
  const minor = BigInt(whole) * 1_000_000n + BigInt(fraction);
  return minor > 0n && minor <= MAX_BASE_UNITS ? minor.toString() : undefined;
}

export function defaultStartMonth(nowMs: number): string {
  const date = new Date(nowMs);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
