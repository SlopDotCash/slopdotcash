import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { packageHasReact } from "../ts.ts";

const withPackage = (pkg: Record<string, unknown>) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "react-optional-"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  return dir;
};

describe("packageHasReact", () => {
  it("counts react declared in optionalDependencies", () => {
    expect(packageHasReact(withPackage({ optionalDependencies: { react: "^19.0.0" } }))).toBe(true);
  });
  it("still counts dependencies and rejects packages without react", () => {
    expect(packageHasReact(withPackage({ dependencies: { react: "^19.0.0" } }))).toBe(true);
    expect(packageHasReact(withPackage({ dependencies: { vue: "^3.0.0" } }))).toBe(false);
  });
});
