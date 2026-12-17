import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findBosAppManifests } from "../../package.ts";

describe("findBosAppManifests symlinked plugins", () => {
  it("finds bos.app.ts under a plugin directory that is a symlink", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-bos-plugin-"));
    try {
      fs.mkdirSync(path.join(scratch, "shared-plugin/src"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "shared-plugin/src/bos.app.ts"), "export default {};\n");
      fs.mkdirSync(path.join(scratch, "plugins/real/src"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "plugins/real/src/bos.app.ts"), "export default {};\n");
      fs.symlinkSync(path.join(scratch, "shared-plugin"), path.join(scratch, "plugins/linked"));
      fs.symlinkSync(path.join(scratch, "nowhere"), path.join(scratch, "plugins/broken"));

      const found = findBosAppManifests(scratch).map((file) => path.relative(scratch, file).split(path.sep).join("/"));
      expect(found).toContain("plugins/linked/src/bos.app.ts");
      expect(found).toContain("plugins/real/src/bos.app.ts");
      expect(found).toHaveLength(2);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
