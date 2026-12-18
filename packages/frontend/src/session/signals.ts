// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"

/** @throws {never} */
export function nextRevalidation(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const visible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") settle();
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) settle();
    };
    const stop = () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", settle);
        window.removeEventListener("pageshow", restored);
      }
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", visible);
      signal.removeEventListener("abort", settle);
    };
    function settle() {
      stop();
      resolve();
    }
    signal.addEventListener("abort", settle, { once: true });
    if (typeof window === "undefined" || typeof document === "undefined") return;
    window.addEventListener("focus", settle);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restored);
  });
}
