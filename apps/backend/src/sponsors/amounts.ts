// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/backend/sponsorProgrammes.md, "Only an out-of-rotation project unlocks a sponsor reallocation or refund intent"
const positiveMinorPattern = /^0*[1-9][0-9]{0,38}$/u;
const nonNegativeMinorPattern = /^[0-9]+$/u;
const maxMinorAmount = (1n << 128n) - 1n;

/** @throws {never} */
export function parsePositiveMinor(raw: string): bigint | undefined {
  const recorded = typeof raw === "string" ? raw.trim() : raw;
  if (!positiveMinorPattern.test(recorded)) return undefined;
  const value = BigInt(recorded);
  return value > 0n && value <= maxMinorAmount ? value : undefined;
}

/** @throws {never} */
export function parseNonNegativeMinor(raw: string): bigint {
  const recorded = typeof raw === "string" ? raw.trim() : raw;
  return nonNegativeMinorPattern.test(recorded) ? BigInt(recorded) : 0n;
}

/** @throws {never} */
export function addMinor(left: string, right: bigint): string {
  return (parseNonNegativeMinor(left) + right).toString();
}

/** @throws {never} */
export function availableMinor(deposited: string, spent: string, reallocated: string, refunded: string): bigint {
  const diff = parseNonNegativeMinor(deposited) - parseNonNegativeMinor(spent) - parseNonNegativeMinor(reallocated) - parseNonNegativeMinor(refunded);
  return diff > 0n ? diff : 0n;
}

/** @throws {never} */
export function statusFromMinor(spent: string, reallocated: string, refunded: string, available: bigint): "active" | "completed" | "reallocated" | "refunded" {
  if (parseNonNegativeMinor(reallocated) > 0n && available === 0n) return "reallocated";
  if (parseNonNegativeMinor(refunded) > 0n && available === 0n) return "refunded";
  if (parseNonNegativeMinor(spent) > 0n && available === 0n) return "completed";
  return "active";
}
