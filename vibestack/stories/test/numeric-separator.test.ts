import { cpSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { generator } from "../emit.ts";

const root = mkdtempSync(join(realpathSync(tmpdir()), "stories-numeric-separator-"));
cpSync(join(import.meta.dirname, "fixtures"), root, { recursive: true });
renameSync(join(root, "modules"), join(root, "node_modules"));
afterAll(() => rmSync(root, { recursive: true }));

it("reads a metadata number written with separators as the number it names", () => {
  const meta = join(root, "src/Meter.meta.ts");
  writeFileSync(meta, readFileSync(meta, "utf8").replace("const full = 100;", "const full = 1_000;"));
  const { index } = generator({ root })();
  const meter = index.components.find((c) => c.name === "Meter")!;
  expect(meter.stories.find((s) => s.id === "kit-meter--value-max")?.args).toEqual({ unit: "mb", value: 1000 });
});
