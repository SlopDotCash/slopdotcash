// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"

/** @throws {never} */
export function nextRevalidation(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const visible = () => {
      if (document.visibilityState === "visible") settle();
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) settle();
    };
    const stop = () => {
      window.removeEventListener("focus", settle);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", restored);
      signal.removeEventListener("abort", settle);
    };
    function settle() {
      stop();
      resolve();
    }
    window.addEventListener("focus", settle);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restored);
    // An abort during the wait settles it, like an already-aborted
    // signal above: stop alone removed the listeners and left the
    // promise pending forever, hanging the caller's loop.
    signal.addEventListener("abort", settle, { once: true });
  });
}
