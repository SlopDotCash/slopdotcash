// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"

const typedAmount = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/u;

/** @throws {never} */
export function decimalToMinor(text: string, decimals: number): string | undefined {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return undefined;
  const match = typedAmount.exec(text.trim());
  if (match === null) return undefined;
  const whole = (match[1] ?? "").replaceAll(",", "");
  if (whole.length > 16) return undefined;
  const fraction = match[2] ?? "";
  if (fraction.length > decimals && /[1-9]/u.test(fraction.slice(decimals))) return undefined;
  const kept = fraction.slice(0, decimals);
  const minor = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(kept.padEnd(decimals, "0") || "0");
  return minor === 0n ? undefined : minor.toString();
}
