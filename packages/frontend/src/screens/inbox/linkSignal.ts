// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"

/** @throws {never} */
export function nextAddressChange(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    if (typeof window === "undefined") return;
    const stop = () => {
      window.removeEventListener("hashchange", settle);
      window.removeEventListener("popstate", settle);
      signal.removeEventListener("abort", stop);
    };
    function settle() {
      stop();
      resolve();
    }
    window.addEventListener("hashchange", settle);
    window.addEventListener("popstate", settle);
    signal.addEventListener("abort", stop, { once: true });
  });
}

const privateQuery = ["case", "submission", "intake", "points", "pointsDispute"] as const;

/** @throws {never} */
export function withoutPrivateQuery(search: string): string {
  const query = new URLSearchParams(search);
  const recordedKey = (key: string) => key.trim().toLowerCase().replaceAll(/[-_\s]+/gu, "");
  const privateKeys = new Set(privateQuery.map(recordedKey));
  for (const key of [...query.keys()]) if (privateKeys.has(recordedKey(key))) query.delete(key);
  const rest = query.toString();
  return rest === "" ? "" : `?${rest}`;
}
