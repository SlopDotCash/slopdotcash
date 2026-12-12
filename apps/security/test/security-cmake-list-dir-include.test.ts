// spec/security/admission.md, "Story: Review every acquired item before granting admission"
import { describe, expect, it } from "vitest";
import { cmakeIncludedPaths } from "../src/scanner/inspect/includes.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("cmakeIncludedPaths", () => {
  it("resolves include() paths anchored at CMAKE_CURRENT_LIST_DIR", () => {
    const included = cmakeIncludedPaths([
      {
        path: "CMakeLists.txt",
        bytes: bytes("include(${CMAKE_CURRENT_LIST_DIR}/scripts/helper.inc)\n"),
      },
      {
        path: "sub/CMakeLists.txt",
        bytes: bytes('include("${CMAKE_CURRENT_LIST_DIR}/helper.inc")\n'),
      },
      { path: "scripts/helper.inc", bytes: bytes("message(STATUS ok)\n") },
      { path: "sub/helper.inc", bytes: bytes("message(STATUS ok)\n") },
    ]);
    expect([...included].sort()).toEqual(["scripts/helper.inc", "sub/helper.inc"]);
  });
});
