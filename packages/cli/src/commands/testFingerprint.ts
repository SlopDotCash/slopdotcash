import fs from "node:fs";
import path from "node:path";
import { testInputs, testReceipt } from "vibestack/util";
import { defineCommand } from "../runner.ts";

interface TestFingerprint {
  readonly package: string;
  readonly fingerprint: string;
  readonly receipt: string;
}

export const testFingerprintCommand = defineCommand({
  name: "test-fingerprint",
  summary: "Print the fingerprint of what a package's tests read, its declared testReads included",
  usage: "pnpm cli test-fingerprint <package directory> [--json]",
  run: ({ positionals }, ctx) => {
    const [dir] = positionals;
    if (dir === undefined || positionals.length !== 1) return { ok: false, message: "Name one package directory, such as apps/points or .", exitCode: 2 };
    const root = path.resolve(ctx.rootDir, dir);
    if (!fs.existsSync(path.join(root, "package.json"))) return { ok: false, message: `${dir} has no package.json.`, exitCode: 2 };
    const packageDir = path.relative(ctx.rootDir, root) || ".";
    const fingerprint = testInputs(root);
    if (fingerprint === undefined) return { ok: false, message: `${packageDir} has no test fingerprint: install Quint's evaluator, and depend on workspace packages by workspace: rather than link:.` };
    const data: TestFingerprint = { package: packageDir, fingerprint, receipt: path.relative(ctx.rootDir, testReceipt(root)) };
    return { ok: true, data, lines: [`${data.package} ${data.fingerprint}`] };
  },
});
