// spec/settlement/prizePots.md, "Deposit steps are limited for each caller address"

export interface DepositLimiter {
  readonly admit: (client: string, now: number) => boolean;
}

/** @throws {never} */
export function depositLimiter(limit: number, windowSeconds: number, trackedCallers: number): DepositLimiter {
  const prepares = new Map<string, ReadonlyArray<number>>();
  return {
    admit: (client, now) => {
      const recent = (prepares.get(client) ?? []).filter((at) => at > now - windowSeconds);
      const admitted = recent.length < limit;
      if (admitted && prepares.size >= trackedCallers) prepares.clear();
      const counted = [...recent, now];
      prepares.set(client, counted.slice(Math.max(0, counted.length - limit)));
      return admitted;
    },
  };
}
