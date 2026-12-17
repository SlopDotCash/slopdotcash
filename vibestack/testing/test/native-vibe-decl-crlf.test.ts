import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isNativeVibeDecl } from "../../vite.ts";

describe("isNativeVibeDecl line endings", () => {
  it("recognizes a generated declaration checked out with CRLF or no trailing newline", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-native-decl-"));
    try {
      const crlf = path.join(scratch, "crlf.d.ts");
      fs.writeFileSync(crlf, 'export * from "./thing.vibe";\r\n');
      expect(isNativeVibeDecl(crlf, "./thing.vibe")).toBe(true);

      const bare = path.join(scratch, "bare.d.ts");
      fs.writeFileSync(bare, 'export * from "./thing.vibe";');
      expect(isNativeVibeDecl(bare, "./thing.vibe")).toBe(true);

      const lf = path.join(scratch, "lf.d.ts");
      fs.writeFileSync(lf, 'export * from "./thing.vibe";\n');
      expect(isNativeVibeDecl(lf, "./thing.vibe")).toBe(true);

      const hand = path.join(scratch, "hand.d.ts");
      fs.writeFileSync(hand, 'export * from "./thing.vibe";\nexport const mine = 1;\n');
      expect(isNativeVibeDecl(hand, "./thing.vibe")).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
