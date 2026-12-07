import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

function workflowFiles(dir: URL): URL[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) return workflowFiles(child);
    return /\.ya?ml$/.test(entry.name) ? [child] : [];
  });
}

describe("workflow action pins", () => {
  test("every external uses: reference is pinned to a full commit SHA", () => {
    const mutable: string[] = [];
    for (const file of workflowFiles(new URL("../.github/", import.meta.url))) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        const ref = /uses:\s*(\S+)/.exec(line)?.[1];
        if (ref && !ref.startsWith("./") && !/@[0-9a-f]{40}$/.test(ref)) {
          mutable.push(ref);
        }
      }
    }
    expect(mutable).toEqual([]);
  });
});
