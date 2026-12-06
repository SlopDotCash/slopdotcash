const readConcurrency = 4;

export async function readText(origin: string, pathname: string, maxBytes: number): Promise<string> {
  const response = await fetch(new URL(pathname, origin), { headers: { accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${pathname} answered ${String(response.status)}`);
  const text = await response.text();
  if (text.length > maxBytes) throw new Error(`${pathname} is larger than ${String(maxBytes)} bytes`);
  return text;
}

export async function readJson(origin: string, pathname: string, maxBytes = 16 * 1024 * 1024): Promise<unknown> {
  return JSON.parse(await readText(origin, pathname, maxBytes)) as unknown;
}

export async function inBatches<T, R>(items: readonly T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += readConcurrency) {
    results.push(...(await Promise.all(items.slice(start, start + readConcurrency).map(read))));
  }
  return results;
}
