// spec/app/index.md, "Every opening shows a page"

function parse(address: string | URL, base?: string | URL): URL | null {
  // Like the native functions, a value that cannot become a string (a Symbol,
  // or an object whose conversion throws) is an error, not an unparseable
  // address: only the URL parsing itself may answer null.
  const text = `${address}`;
  const baseText = base === undefined ? undefined : `${base}`;
  try {
    return new URL(text, baseText);
  } catch {
    return null;
  }
}

function any(signals: Iterable<AbortSignal>): AbortSignal {
  const sources = [...signals];
  for (const source of sources) {
    if (!(source instanceof AbortSignal)) throw new TypeError("AbortSignal.any signals must be AbortSignals");
  }
  const controller = new AbortController();
  const aborted = sources.find((source) => source.aborted);
  if (aborted !== undefined) {
    controller.abort(aborted.reason);
    return controller.signal;
  }
  for (const source of sources) source.addEventListener("abort", () => controller.abort(source.reason), { once: true, signal: controller.signal });
  return controller.signal;
}

function provide(owner: object, name: string, value: unknown): void {
  if (!(name in owner)) Object.defineProperty(owner, name, { value, configurable: true, writable: true });
}

provide(URL, "parse", parse);
provide(URL, "canParse", (address: string | URL, base?: string | URL) => parse(address, base) !== null);
provide(AbortSignal, "any", any);

export {};
