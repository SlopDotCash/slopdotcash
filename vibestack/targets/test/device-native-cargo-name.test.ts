import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { planUniffiDev } from "../../device-native.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-cargo-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function appWithCargo(name: string, cargoToml: string): string {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, "crates", "core", "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "crates", "core", "src", "core.udl"), "", "utf8");
  fs.writeFileSync(path.join(dir, "crates", "core", "Cargo.toml"), cargoToml, "utf8");
  return dir;
}

describe("planUniffiDev library name", () => {
  it("reads a single-quoted package or lib name from Cargo.toml", () => {
    const pkg = appWithCargo("pkg", "[package]\nname = 'my-core'\nversion = '0.1.0'\n");
    const pkgPlan = planUniffiDev({ appDir: pkg, platform: "android" });
    expect(pkgPlan.steps[1]?.args).toContain(
      path.join(pkg, "android", "app", "src", "main", "jniLibs", "arm64-v8a", "libmy_core.so"),
    );
    const lib = appWithCargo("lib", "[package]\nname = \"pkg\"\n\n[lib]\nname = 'ffi-core'\n");
    const libPlan = planUniffiDev({ appDir: lib, platform: "android" });
    expect(libPlan.steps[1]?.args).toContain(
      path.join(lib, "android", "app", "src", "main", "jniLibs", "arm64-v8a", "libffi_core.so"),
    );
    const mismatched = appWithCargo("mismatched", "[package]\nname = \"my-core'\n");
    const mismatchedPlan = planUniffiDev({ appDir: mismatched, platform: "android" });
    expect(mismatchedPlan.steps[1]?.args).toContain(
      path.join(mismatched, "android", "app", "src", "main", "jniLibs", "arm64-v8a", "libcore.so"),
    );
  });
});
