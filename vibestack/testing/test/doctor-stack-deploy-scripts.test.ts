import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkStack, stackProblems } from "../../doctor.ts";

const tempDirs: string[] = [];

function scratch(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-doctor-deploy-"));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("doctor reads every deploy script form", () => {
  it("flags wrangler pages and versions deploys, versioned runners and Windows shims", () => {
    const dir = scratch({
      "package.json": JSON.stringify({
        scripts: {
          ship: "wrangler deploy",
          pages: "wrangler pages deploy dist",
          versions: "wrangler versions deploy",
          latest: "npx wrangler@latest deploy",
          pinned: "pnpm dlx wrangler@4 pages deploy dist",
          windows: "wrangler.cmd deploy",
          infra: "terraform.exe apply",
        },
      }),
    });
    expect(stackProblems(dir)).toEqual([
      "package.json script ship deploys without Alchemy",
      "package.json script pages deploys without Alchemy",
      "package.json script versions deploys without Alchemy",
      "package.json script latest deploys without Alchemy",
      "package.json script pinned deploys without Alchemy",
      "package.json script windows deploys without Alchemy",
      "package.json script infra deploys without Alchemy",
    ]);
    expect(checkStack(dir).status).not.toBe("ok");
  });

  it("keeps dev, list, upload and lookalike scripts clean", () => {
    const dir = scratch({
      "package.json": JSON.stringify({
        scripts: {
          dev: "wrangler dev",
          pagesDev: "wrangler pages dev",
          list: "wrangler versions list",
          upload: "wrangler versions upload",
          deployments: "wrangler pages deployment list",
          tail: "wrangler tail",
          lookalike: "mywrangler deploy",
          hyphen: "wrangler-deploy",
          latestDev: "npx wrangler@latest dev",
          bare: "terraform",
        },
      }),
    });
    expect(stackProblems(dir)).toEqual([]);
    expect(checkStack(dir).status).toBe("ok");
  });
});
