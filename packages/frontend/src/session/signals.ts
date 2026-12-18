// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"

/** @throws {never} */
export function nextRevalidation(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const hasWindow = typeof window !== "undefined";
    const hasDocument = typeof document !== "undefined";
    const visible = () => {
      if (document.visibilityState === "visible") settle();
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) settle();
    };
    const stop = () => {
      if (hasWindow) {
        window.removeEventListener("focus", settle);
        window.removeEventListener("pageshow", restored);
      }
      if (hasDocument) document.removeEventListener("visibilitychange", visible);
      signal.removeEventListener("abort", settle);
    };
    function settle() {
      stop();
      resolve();
    }
    signal.addEventListener("abort", settle, { once: true });
    if (!hasWindow || !hasDocument) return;
    window.addEventListener("focus", settle);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restored);
  });
}
