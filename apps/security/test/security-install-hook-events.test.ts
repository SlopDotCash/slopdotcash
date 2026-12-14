// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { installHookCommands } from "../src/scanner/inspect/rules.ts";

const manifest = (scripts: Record<string, string | string[]>) => JSON.stringify({ scripts });

describe("installHookCommands lifecycle events", () => {
  it("reads every npm script npm runs while installing, not only preinstall/install/postinstall/prepare/prepublish", () => {
    const commands = installHookCommands(
      "package.json",
      manifest({
        preinstall: "node a.js",
        install: "node b.js",
        postinstall: "node c.js",
        prepublish: "node d.js",
        preprepare: "node e.js",
        prepare: "node f.js",
        postprepare: "node g.js",
        prepack: "node h.js",
        postpack: "node i.js",
        dependencies: "node j.js",
        "pnpm:devPreinstall": "node k.js",
        prepublishOnly: "node publish-only.js",
        test: "vitest",
      }),
    );
    expect(commands).toEqual([
      "node a.js",
      "node b.js",
      "node c.js",
      "node d.js",
      "node e.js",
      "node f.js",
      "node g.js",
      "node h.js",
      "node i.js",
      "node j.js",
      "node k.js",
    ]);
  });

  it("reads every Composer event that fires while installing, updating, or creating a project", () => {
    const commands = installHookCommands(
      "composer.json",
      manifest({
        "pre-install-cmd": "php a.php",
        "post-install-cmd": ["php b.php"],
        "pre-update-cmd": "php c.php",
        "post-update-cmd": "php d.php",
        "pre-autoload-dump": "php e.php",
        "post-autoload-dump": "php f.php",
        "pre-dependencies-solving": "php o.php",
        "post-dependencies-solving": "php p.php",
        "post-root-package-install": "php g.php",
        "post-create-project-cmd": "php h.php",
        "pre-package-install": "php i.php",
        "post-package-install": "php j.php",
        "pre-package-update": "php k.php",
        "post-package-update": "php l.php",
        "pre-package-uninstall": "php m.php",
        "post-package-uninstall": "php n.php",
        "pre-status-cmd": "php status-only.php",
        "pre-archive-cmd": "php archive-only.php",
        test: "phpunit",
      }),
    );
    expect(commands).toEqual([
      "php a.php",
      "php b.php",
      "php c.php",
      "php d.php",
      "php e.php",
      "php f.php",
      "php o.php",
      "php p.php",
      "php g.php",
      "php h.php",
      "php i.php",
      "php j.php",
      "php k.php",
      "php l.php",
      "php m.php",
      "php n.php",
    ]);
  });

  it("still reads nothing from other manifests or malformed JSON", () => {
    expect(installHookCommands("deno.json", manifest({ postinstall: "node a.js" }))).toEqual([]);
    expect(installHookCommands("package.json", "{")).toEqual([]);
    expect(installHookCommands("composer.json", manifest({}))).toEqual([]);
  });
});
