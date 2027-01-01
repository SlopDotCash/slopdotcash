import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

const cleanupDirs: string[] = [];

afterEach(() => {
  for (const dir of cleanupDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("emulator audit Java sources", () => {
  it("scans .java files under src/main/java for SDK imports, URLs and HTTP clients", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-emu-java-"));
    cleanupDirs.push(root);
    const dir = path.join(root, "app/src/main/java");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app")\n');
    fs.writeFileSync(
      path.join(dir, "Pay.java"),
      [
        "import com.stripe.Stripe;",
        "import okhttp3.OkHttpClient;",
        'class Pay { String url = "https://api.stripe.com/v1"; OkHttpClient client = new OkHttpClient(); }',
        "// import com.openai.OpenAI in a comment must not count",
      ].join("\n"),
    );

    const audit = auditExternalServices(root);
    expect(audit.scannedFiles).toBe(1);
    expect(audit.ok).toBe(false);
    expect(audit.uncovered.map((s) => s.service)).toEqual(["stripe"]);
    expect(audit.httpClients.map((h) => h.service)).toContain("okhttp3");
  });
});
