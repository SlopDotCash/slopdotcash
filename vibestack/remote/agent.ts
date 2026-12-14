// Which files make up the box agent, and their digest. The agent directory on
// a box is named by the digest, so an old session keeps running its own copy
// while a new one uploads the current files beside it.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const HERE = import.meta.dirname;
/** box.ts from source, box.js from the published dist. */
export const AGENT_ENTRY = fs.existsSync(path.join(HERE, "box.ts")) ? "box.ts" : "box.js";

/** Absolute paths of the agent's files: this directory's modules and bootstrap.sh, without tests or declarations. */
export function agentFiles(): string[] {
  return fs.readdirSync(HERE)
    .filter((name) => /\.(?:ts|js|sh)$/.test(name) && !name.endsWith(".d.ts") && name !== "shim.sh")
    .sort()
    .map((name) => path.join(HERE, name));
}

export function agentDigest(files: readonly string[]): string {
  const hash = createHash("sha256");
  // Length-frame each name and body: NUL separators alone let one file's body spell the next file's
  // name, so two different file sets could share the digest that names the agent directory.
  for (const file of files) {
    const name = Buffer.from(path.basename(file));
    const body = fs.readFileSync(file);
    hash.update(`${name.length}:`).update(name).update(`${body.length}:`).update(body);
  }
  return hash.digest("hex").slice(0, 16);
}

export function bootstrapDigest(files: readonly string[]): string {
  const bootstrap = files.find((file) => path.basename(file) === "bootstrap.sh");
  return bootstrap ? createHash("sha256").update(fs.readFileSync(bootstrap)).digest("hex").slice(0, 16) : "";
}
