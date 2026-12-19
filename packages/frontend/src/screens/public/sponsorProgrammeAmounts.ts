// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";

const stableDecimals = 6;
const decimalPattern = /^(?:(?<whole>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?<fraction>\d{1,6}))?|\.(?<bareFraction>\d{1,6}))$/u;
const minorPattern = /^(?:0|[1-9][0-9]*)$/u;

function parseMinor(minor: string): bigint | undefined {
  return minorPattern.test(minor) ? BigInt(minor) : undefined;
}

export function formatMinorAsset(minor: string, asset: string): string {
  const amount = minor.trim();
  const ticker = asset.trim();
  const parsed = parseMinor(amount);
  const shown = parsed === undefined ? amount || "—" : formatBaseUnits({ value: parsed, decimals: stableDecimals });
  return ticker === "" ? shown : `${shown} ${ticker}`;
}

export function formatMinorInput(minor: string): string {
  const parsed = parseMinor(minor.trim());
  return parsed === undefined ? "" : formatBaseUnits({ value: parsed, decimals: stableDecimals }).replaceAll(",", "");
}

export function parseStableDisplayToMinor(raw: string): string | undefined {
  const trimmed = raw.trim();
  const matched = decimalPattern.exec(trimmed);
  if (matched?.groups === undefined) return undefined;
  const whole = (matched.groups.whole ?? "0").replaceAll(",", "");
  const fraction = (matched.groups.fraction ?? matched.groups.bareFraction ?? "").padEnd(stableDecimals, "0");
  const minor = BigInt(whole) * 1_000_000n + BigInt(fraction);
  return minor > 0n ? minor.toString() : undefined;
}

export function defaultStartMonth(nowMs: number): string {
  if (!Number.isFinite(nowMs)) return "";
  const date = new Date(nowMs);
  const year = date.getUTCFullYear();
  if (year < 0 || year > 9999) return "";
  return `${String(year).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
