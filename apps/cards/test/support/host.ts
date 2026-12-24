// spec/cards/charges.md, "Story: Charge a saved card once for a rejected pull request, and give the money back when it is due"
import { Logger } from "effect";
import type { ExecutionContext, Fetcher } from "@repo/platform/bindings";
import { type MemoryD1, openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";

const migrations = readMigrations();

/** @throws {never} */
export function memoryDatabase(before?: string): MemoryD1 {
  try {
    return openMemoryD1(before === undefined ? migrations : migrations.filter(({ file }) => file < before));
  } catch (cause) {
    return cause as never;
  }
}

/** @throws {never} */
export function migrationSql(file: string): string {
  return migrations.find((migration) => migration.file === file)?.sql ?? "";
}

export const context: ExecutionContext = { waitUntil: () => undefined };

/** @throws {never} */
export function bindingOf(answer: (request: Request) => Promise<Response>): Fetcher {
  return { fetch: async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => await answer(new Request(input, init)) };
}

/** @throws {never} */
export function mailbox() {
  const alerts: unknown[] = [];
  const mail = { works: true };
  const binding = bindingOf(async (request) => {
    if (!mail.works || new URL(request.url).pathname !== "/v1/card-alert") return new Response(null, { status: 500 });
    alerts.push(await request.json());
    return new Response(null, { status: 202 });
  });
  return { alerts, mail, binding };
}

/** @throws {never} */
export function noticeRequest(url: string, body: string, signature: string): Request {
  return new Request(url, { method: "POST", body, headers: { "stripe-signature": signature } });
}

/** @throws {never} */
export function keptLogs() {
  const lines: string[] = [];
  const keep = Logger.map(Logger.formatJson, (line) => {
    lines.push(line);
  });
  return { lines, layer: Logger.layer([keep]) };
}
