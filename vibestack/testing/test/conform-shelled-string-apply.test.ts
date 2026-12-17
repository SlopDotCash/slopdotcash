import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shelled } from "../../conform.ts";
const rootWith = (body: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "shelled-"));
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.writeFileSync(path.join(root, "src", "shell.ts"),
    `import * as m from "../gen/foo.effect.ts";\n${body}\n`);
  return root;
};
describe("shelled namespace apply", () => {
  it("ignores alias.apply that only appears in a string", () => {
    expect(shelled(rootWith('const note = "m.apply(state)";')).has("foo")).toBe(false);
  });
  it("still sees a real alias.apply call", () => {
    expect(shelled(rootWith("m.apply(state);")).has("foo")).toBe(true);
  });
});
