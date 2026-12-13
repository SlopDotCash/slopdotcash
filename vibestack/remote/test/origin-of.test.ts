import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { originOf } from "../machine.ts";

test("originOf reads git config case, comments and quoting", () => {
  const dir = mkdtempSync(join(tmpdir(), "origin-of-"));
  try {
    const write = (config: string) => writeFileSync(join(dir, "config"), config);
    write('[remote "origin"]\n\turl = git@github.com:a/b.git ; mirror\n');
    expect(originOf(dir)).toBe("git@github.com:a/b.git");
    write('[Remote "origin"]\n\tURL = git@github.com:a/b.git\n');
    expect(originOf(dir)).toBe("git@github.com:a/b.git");
    write('[remote "origin"]\n\turl = "git@github.com:a/b.git" # mirror\n');
    expect(originOf(dir)).toBe("git@github.com:a/b.git");
    write('[remote "Origin"]\n\turl = git@github.com:a/b.git\n');
    expect(originOf(dir)).toBeNull();
    write('[remote "origin"]\n\turl = git@github.com:a/b.git\n');
    expect(originOf(dir)).toBe("git@github.com:a/b.git");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
