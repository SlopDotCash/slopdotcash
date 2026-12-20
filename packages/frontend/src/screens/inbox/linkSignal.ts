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

const privateQueryNames: ReadonlySet<string> = new Set(privateQuery.map((key) => key.toLowerCase()));

/** @throws {never} */
export function withoutPrivateQuery(search: string): string {
  const recorded = search.trim().replace(/^\?/u, "").split("#")[0] ?? "";
  const kept = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(recorded)) {
    const name = key.trim();
    if (!privateQueryNames.has(name.toLowerCase())) kept.append(name, value);
  }
  const rest = kept.toString();
  return rest === "" ? "" : `?${rest}`;
}
