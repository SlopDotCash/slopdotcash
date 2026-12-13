// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";

describe('localInstallHelpers cd directory lookup (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("resolves cd targets against the acquired directories without rescanning every file per cd", () => {
    const fillers = Array.from({ length: 5000 }, (_, index) => ({
      path: `d${String(index).padStart(5, "0")}/file.txt`,
      text: "x\n",
    }));
    const files = [
      { path: "install.sh", text: "#!/bin/sh\n" },
      { path: "sub/helper.sh", text: "#!/bin/sh\necho helper\n" },
      { path: "top.sh", text: "#!/bin/sh\necho top\n" },
      ...fillers,
    ];
    const script = [
      ...Array.from({ length: 5000 }, () => 'cd missing-dir\ncd "$(dirname "$0")"'),
      "cd sub",
      "sh ./helper.sh",
      'cd "$(dirname "$0")"',
      "sh ./top.sh",
      "",
    ].join("\n");
    const helpers = localInstallHelpers(files, [{ path: "install.sh", text: script, directory: "", file: true }]);
    assert.deepStrictEqual([...helpers.included].sort(), ["sub/helper.sh", "top.sh"]);
    assert.deepStrictEqual(helpers.unacquired, []);
  });

  it("still treats a cd into a path that only names a file as unresolved", () => {
    const files = [
      { path: "install.sh", text: "#!/bin/sh\n" },
      { path: "sub", text: "not a directory\n" },
      { path: "helper.sh", text: "#!/bin/sh\necho helper\n" },
    ];
    const helpers = localInstallHelpers(files, [
      { path: "install.sh", text: "cd sub\nsh ./helper.sh\n", directory: "", file: true },
    ]);
    assert.deepStrictEqual([...helpers.included], []);
    assert.strictEqual(helpers.unacquired.length, 1);
  });
});
