const readConcurrency = 4;
export const maxPublicJsonBytes = 16 * 1024 * 1024;

function decodeUtf8(pathname: string, bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${pathname} is not valid UTF-8`);
  }
}

function declaredByteLength(response: Response): number | undefined {
  if (response.headers.get("content-encoding") !== null) return undefined;
  const raw = response.headers.get("content-length")?.trim();
  if (raw === undefined || !/^\d+$/u.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

export async function readText(origin: string, pathname: string, maxBytes: number): Promise<string> {
  const baseOrigin = new URL(origin).origin;
  let target = new URL(pathname, baseOrigin);
  if (target.origin !== baseOrigin) {
    throw new Error(`${pathname} escapes origin ${baseOrigin}`);
  }
  const signal = AbortSignal.timeout(30_000);
  let response: Response;
  for (let redirects = 0; ; redirects += 1) {
    response = await fetch(target, { headers: { accept: "application/json" }, signal, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => undefined);
    if (location === null) break;
    let next: URL;
    try {
      next = new URL(location, target);
    } catch {
      break;
    }
    if (next.origin !== baseOrigin) {
      throw new Error(`${pathname} escapes origin ${baseOrigin}`);
    }
    if (redirects >= 5) {
      throw new Error(`${pathname} redirected too many times`);
    }
    target = next;
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`${pathname} answered ${String(response.status)}`);
  }
  const tooLarge = () => new Error(`${pathname} is larger than ${String(maxBytes)} bytes`);
  const declared = declaredByteLength(response);
  if (declared !== undefined && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  const body = response.body;
  if (body === null) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw tooLarge();
    return decodeUtf8(pathname, bytes);
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let emptyReads = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength === 0) {
        emptyReads += 1;
        if (emptyReads > 1024) {
          await reader.cancel().catch(() => undefined);
          throw new Error(`${pathname} answered with too many empty chunks`);
        }
        continue;
      }
      emptyReads = 0;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decodeUtf8(pathname, joined);
}

export async function readJson(origin: string, pathname: string, maxBytes = maxPublicJsonBytes): Promise<unknown> {
  return JSON.parse(await readText(origin, pathname, maxBytes)) as unknown;
}

export async function inBatches<T, R>(items: readonly T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += readConcurrency) {
    results.push(...(await Promise.all(items.slice(start, start + readConcurrency).map(read))));
  }
  return results;
}
