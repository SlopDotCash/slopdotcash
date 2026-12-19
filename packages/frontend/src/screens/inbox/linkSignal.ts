// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"

/** @throws {never} */
export function nextAddressChange(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const stop = () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("hashchange", settle);
        window.removeEventListener("popstate", settle);
      }
      signal.removeEventListener("abort", settle);
    };
    function settle() {
      stop();
      resolve();
    }
    if (typeof window === "undefined") {
      signal.addEventListener("abort", settle, { once: true });
      return;
    }
    window.addEventListener("hashchange", settle);
    window.addEventListener("popstate", settle);
    signal.addEventListener("abort", settle, { once: true });
  });
}

const privateQuery = ["case", "submission", "intake", "points", "pointsDispute"] as const;

/** @throws {never} */
export function withoutPrivateQuery(search: string): string {
  const query = new URLSearchParams(search);
  for (const key of privateQuery) query.delete(key);
  const rest = query.toString();
  return rest === "" ? "" : `?${rest}`;
}
