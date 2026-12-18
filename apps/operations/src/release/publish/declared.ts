// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
import { statSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** @throws {Error} */
export async function declaredWrites(file: string): Promise<unknown> {
  // Node caches dynamic imports by URL, so a tables module rewritten during
  // this process (a rebuild between publish steps) would otherwise keep
  // answering with its first writes. Key the import on the file's stamp.
  const stamp = statSync(file);
  const url = pathToFileURL(file);
  url.searchParams.set("stamp", `${stamp.mtimeMs}-${stamp.size}`);
  const loaded: unknown = await import(url.href);
  return typeof loaded === "object" && loaded !== null && "writes" in loaded ? loaded.writes : undefined;
}
