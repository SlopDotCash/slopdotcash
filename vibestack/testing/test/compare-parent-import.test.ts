import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { compareSpecs } from "../../compare.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const money = `# Money

## Story: Amounts are limb lists

### Zero is one limb

\`\`\`quint
type Amount = List[int]
pure val zero: Amount = List(0)
\`\`\`
`;

const door = (title: string) => `# ${title}

## Story: Open the door

### Opening sets the flag

\`\`\`quint
import money as M from "../settlement/money"
type Door = { open: bool, amount: M::Amount }
pure val initial: Door = { open: false, amount: M::zero }
pure def canOpen(p: Door): bool = not(p.open)
pure def open(p: Door): Door = { ...p, open: true }
pure def alwaysDoor(p: Door): bool = true
\`\`\`
`;

describe("compareSpecs parent imports", () => {
  it("compares specs that import from a parent directory", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-compare-"));
    dirs.push(root);
    fs.mkdirSync(path.join(root, "spec", "backend"), { recursive: true });
    fs.mkdirSync(path.join(root, "spec", "settlement"), { recursive: true });
    fs.writeFileSync(path.join(root, "spec", "settlement", "money.md"), money);
    fs.writeFileSync(path.join(root, "spec", "backend", "door.md"), door("Door"));
    fs.writeFileSync(path.join(root, "spec", "backend", "door-v2.md"), door("Door v2"));
    const result = await compareSpecs("spec/backend/door.md", "spec/backend/door-v2.md", {
      cwd: root,
      simulate: false,
      prove: false,
    });
    expect(result.paired).toEqual(["open"]);
    expect(result.equivalent).toBe(true);
  });
});
