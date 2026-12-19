// spec/app/index.md, "Every opening shows a page"

function parse(address: string | URL, base?: string | URL): URL | null {
  try {
    return new URL(address, base);
  } catch {
    return null;
  }
}

function any(signals: Iterable<AbortSignal>): AbortSignal {
  const sources = [...signals];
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
