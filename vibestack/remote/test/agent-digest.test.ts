import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { agentDigest } from "../agent.ts";

test("one file whose body spells the next file does not share the two-file digest", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-digest-"));
  const write = (name: string, body: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, body);
    return file;
  };
  const two = [write("a.ts", "b"), write("c.ts", "d")];
  const oneDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-digest-one-"));
  const one = path.join(oneDir, "a.ts");
  fs.writeFileSync(one, "b\0c.ts\0d");
  expect(agentDigest([one])).not.toBe(agentDigest(two));
});
