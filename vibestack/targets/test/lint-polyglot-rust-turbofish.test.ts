import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { lintPolyglotOwner } from "../../lint-polyglot.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-lint-rs-turbofish-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("lintPolyglotOwner Rust turbofish calls", () => {
  it("flags authenticated, declassify and parse_sender behind turbofish generics", async () => {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n');
    fs.writeFileSync(path.join(dir, "src/lib.rs"), [
      "#![forbid(unsafe_code)]",
      "pub fn bad() {",
      "    let _ = authenticated::<Admin>(Role::Admin);",
      "    let _ = declassify_to_api::<Token>(&tok);",
      "    let _ = parse_sender::<Sender>(&req.headers);",
      "}",
      "",
    ].join("\n"));
    const res = await lintPolyglotOwner(dir, "rust");
    const rules = res.issues.map((issue) => issue.rule);
    expect(rules).toContain("machine/senders");
    expect(rules).toContain("machine/egress");
    expect(rules).toContain("machine/requests");
  });
});
