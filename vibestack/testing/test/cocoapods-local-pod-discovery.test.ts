import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("cocoapods local pod discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers local pods declared with a path in the Podfile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/old", "libs/one#2"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "platform :ios, '15.0'\ntarget 'App' do\n  pod 'One', :path => 'libs/one'\n  pod 'Two', path: 'libs/two'\n  # pod 'Old', :path => 'libs/old'\n  pod 'Remote', '~> 1.0'\nend\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Podfile"), "target 'App' do\r\n  pod 'One',\r\n    :path => 'libs/one'\r\n  pod('Two', path: 'libs/two')\r\n  pod 'Hash', :path => 'libs/one#2'\r\n  # pod 'Old', :path => 'libs/old'\r\n  pod 'Remote', '~> 1.0'\r\nend\r\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(root, "Podfile"), "=begin\npod 'Old', :path => 'libs/old'\n=end\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "target 'App' do\n  pod 'One', :path =>\n    'libs/one'\n  pod 'Two', :path => \\\n    'libs/two'\n# pod 'Old', :path =>\n    'libs/old'\nend\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "Podfile"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a local pod that symlinks outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(outside, "Mod.swift"), "public let value = 1\n");
      fs.symlinkSync(outside, path.join(root, "libs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :path => 'libs/one'\npod 'Linked', :path => 'libs/linked'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("reads a one-line pod after a semicolon and a root local pod", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-oneline-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Mod.swift"), "public let root = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"), "target 'App' do; pod 'One', :path => 'libs/one'; end\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "target 'App' do pod 'One', :path => 'libs/one' end\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'Root', :path => '.'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'Root', :path => './'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a local pod declared through a podspec", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-podspec-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :podspec => 'libs/one/One.podspec'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'Two', podspec: 'libs/two/Two.podspec'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :podspec => '../one/One.podspec'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a pod declaration inside a multiline string literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-multiline-string-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "note = \"release notes\npod 'Fake', :path => 'libs/fake'\n\"\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a pod declaration spelled inside a single-line string", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-string-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "note = \"x; pod 'Fake', :path => 'libs/fake'\"\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not expand or partially match an interpolated pod path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-interp-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "dir = 'libs'\npod 'Fake', :path => \"#{dir}/fake\"\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a pod declaration inside a heredoc or after __END__", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-heredoc-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "note = <<~RUBY\npod 'Fake', :path => 'libs/fake'\nRUBY\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :path => 'libs/one'\n__END__\npod 'Fake', :path => 'libs/fake'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("ignores a heredoc marker in a comment and keeps a plain heredoc open past an indented tag", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-heredoc-comment-"));
    try {
      for (const dir of ["libs/one", "libs/fake", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "# example <<EOF\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "note = <<NOTES\npod 'Fake', :path => 'libs/fake'\n  NOTES\npod 'One', :path => 'libs/one'\nNOTES\npod 'Two', :path => 'libs/two'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads a one-line then-pod and ignores pod text inside a %q literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-then-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "if ENV['LOCAL'] then pod 'One', path: 'libs/one' end\nnote = %q{pod 'Fake', path: 'libs/fake'}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not treat a spaced << append as a heredoc opener", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-coco-append-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "Podfile"), "plugins << some_plugin\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not treat an unspaced << append as a heredoc opener", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-coco-append-unspaced-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "index.ts"), "export const value = 1;\n");
      fs.writeFileSync(path.join(root, "Podfile"), "plugins <<some_plugin\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "plugins<<some_plugin\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "note = <<NOTES\npod 'Fake', :path => 'libs/fake'\nNOTES\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not scan a pod declaration inside a quoted heredoc opener body", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-quoted-heredoc-"));
    try {
      for (const pkg of ["one", "fake"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "mod.py"), "VALUE = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"),
        "note = <<'RUBY'\npod 'Fake', :path => 'libs/fake'\nRUBY\n" +
        'other = <<~"RUBY"\n  pod \'Fake\', :path => \'libs/fake\'\n  RUBY\n' +
        "pod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("anchors the path option outside strings and refuses a remote podspec", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-anchor-"));
    try {
      for (const pkg of ["one", "fake"]) {
        fs.mkdirSync(path.join(root, "libs", pkg), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", pkg, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'Fake', :git => 'https://example.invalid/path: libs/fake'\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :podspec => 'https://example.invalid/libs/one/One.podspec'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a local pod whose double-quoted path contains an apostrophe", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cocoapods-apostrophe-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "O'Brien"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "O'Brien", "Pod.swift"), "public func run() {}\n");
      fs.writeFileSync(path.join(root, "Podfile"), 'pod \'One\', path: "libs/O\'Brien"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not read a Podfile symlinked outside the root, but reads an in-root symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-config-link-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-config-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(outside, "Podfile"), "pod 'One', :path => 'libs/one'\n");
      fs.symlinkSync(path.join(outside, "Podfile"), path.join(root, "Podfile"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.rmSync(path.join(root, "Podfile"));
      fs.writeFileSync(path.join(root, "Podfile.local"), "pod 'One', :path => 'libs/one'\n");
      fs.symlinkSync(path.join(root, "Podfile.local"), path.join(root, "Podfile"));
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("discovers a local pod declared with a brace hash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-brace-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/old"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "target 'App' do\n  pod 'One', { path: 'libs/one' }\n  pod('Two', { :path => 'libs/two' })\n  # pod 'Old', { path: 'libs/old' }\nend\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a local pod declared with a bare multiline brace hash", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-brace-multiline-"));
    try {
      for (const dir of ["libs/one", "libs/two"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "libs", "two", "Two.podspec"), "Pod::Spec.new\n");
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', {\n  path: 'libs/one'\n}\npod 'Two', {\n  :podspec => 'libs/two/Two.podspec'\n}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("decodes Ruby escapes by quote kind in a local pod path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-escape-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "a\tb"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "a\tb", "Mod.swift"), "public let value = 1\n");
      fs.mkdirSync(path.join(root, "libs", "atb"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "atb", "Mod.swift"), "public let value = 2\n");
      fs.writeFileSync(path.join(root, "Podfile"), 'pod "One", :path => "libs/a\\tb"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :path => 'libs/a\\tb'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a local pod whose name starts on the line after pod(", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-wrapped-name-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "One.swift"), "public let value = 1\n");
      const podfile = path.join(root, "Podfile");
      fs.writeFileSync(podfile, "pod('One',\n  path: 'libs/one'\n)\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, "pod(\n  'One',\n  path: 'libs/one'\n)\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, "pod( \n\t'One', path: 'libs/one')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a duplicate path option last, as a Ruby hash does", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-duppath-"));
    try {
      for (const dir of ["libs/fake", "libs/one"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "libs", "fake", "Fake.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "One.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "libs", "one", "Two.swift"), "public let value = 2\n");
      const podfile = path.join(root, "Podfile");
      fs.writeFileSync(podfile, "pod 'X', path: 'libs/fake', path: 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(podfile, "pod 'X', :path => 'libs/one', :path => 'libs/fake'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, "pod 'X', path: 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("does not let a =begin inside a multiline string erase a live pod", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-begin-string-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/One.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"),
        'note = "x\n=begin\n"\npod \'One\', :path => \'libs/one\'\n=end\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "=begin\npod 'One', :path => 'libs/one'\n=end\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("a later non-string path option suppresses an earlier string one", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-nonstring-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/One.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "libs/one/Two.swift"), "public let value = 2\n");
      const podfile = path.join(root, "Podfile");
      fs.writeFileSync(podfile, "pod 'X', path: 'libs/one', path: some_variable\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(podfile, "pod 'X', path: some_variable, path: 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a pod declaration inside a Ruby regex literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-regex-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "One.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"),
        "note = /; pod 'Fake', path: 'libs\\/fake'/\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "ratio = total / count\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pattern = %r{pod 'Fake', path: 'libs/fake'}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pattern = %r|; pod 'Fake', path: 'libs/fake'|\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("reads a local pod whose option value wraps after the label colon", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-labelwrap-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/One.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "libs/one/Two.swift"), "public let value = 2\n");
      const podfile = path.join(root, "Podfile");
      fs.writeFileSync(podfile, "pod 'One', path:\n  'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(podfile, "pod 'One', :path =>\n  'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers pods in a brace block and an else branch", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-brace-"));
    try {
      for (const dir of ["libs/one", "libs/two", "libs/three"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Mod.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"), "target('App') { pod 'One', path: 'libs/one' }\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "if ENV['LOCAL'] then pod 'One', path: 'libs/one' else pod 'One', path: 'libs/two' end\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Podfile"), "cond && pod 'Three', path: 'libs/three'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a local pod after an apostrophe in a heredoc or regex literal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-heredoc-apos-"));
    try {
      fs.mkdirSync(path.join(root, "libs/one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs/one/One.swift"), "public let value = 1\n");
      const podfile = path.join(root, "Podfile");
      fs.writeFileSync(podfile, "note = <<~TEXT\n  it's a note\nTEXT\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, "pattern = /don't/\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("decodes unicode and hex Ruby escapes in a double-quoted local pod path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-uescape-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "One.swift"), "public let value = 1\n");
      const podfile = path.join(root, "Podfile");
      fs.writeFileSync(podfile, 'pod \'One\', :path => "libs/\\u006fne"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, 'pod \'One\', :path => "libs/\\x6fne"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, 'pod \'One\', :path => "libs/\\u{6f}ne"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(podfile, 'pod \'One\', :path => "libs/\\157ne"\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a live pod after many multiline strings and unterminated =begin lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-many-strings-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"),
        "'a\nb'\n".repeat(20000) + "pod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "=begin\n".repeat(20000) + "pod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "=begin\npod 'Fake', :path => 'libs/fake'\n=end\npod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("skips an oversized Podfile before reading it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', :path => 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), `pod 'One', :path => 'libs/one'\n#${"x".repeat(1048576)}\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("discovers a local pod in a very long non-parenthesized declaration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-long-decl-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      const subspecs = Array.from({ length: 30000 }, () => "'Sub'").join(", ");
      fs.writeFileSync(path.join(root, "Podfile"),
        `pod 'One', :path => 'libs/one', :subspecs => [${subspecs}]\n`);
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("discovers a local pod declared with percent-literal name and path", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-percent-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'One', path: %q{libs/one}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod %q{One}, path: 'libs/one'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "note = %q{pod 'Ghost', path: 'libs/one'}\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("stays fast on a Podfile dense with slashes and heredoc candidates", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-dense-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      const dense = "value = " + "1/".repeat(20000) + "\n" + "x<<A ".repeat(20000) + "\n";
      fs.writeFileSync(path.join(root, "Podfile"), dense + "pod 'One', :path => 'libs/one'\n");
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("stays fast on many unterminated heredoc opener lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-heredoc-dense-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      const openers = Array.from({ length: 20000 }, (_, i) => `x${i} = <<~EOS${i}`).join("\n") + "\n";
      fs.writeFileSync(path.join(root, "Podfile"), openers + "pod 'One', :path => 'libs/one'\n");
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("pins that a non-literal pod path is not discovered and a modifier conditional is", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-nonliteral-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', path: File.expand_path('libs/one', __dir__)\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', path: 'libs/one' if ENV['X']\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a pod declaration inside a regex after a match operator", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-match-regex-"));
    try {
      for (const dir of ["libs/one", "libs/fake"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "One.swift"), "public let value = 1\n");
      }
      fs.writeFileSync(path.join(root, "Podfile"),
        "if name =~ /; pod 'Fake', path: 'libs\\/fake'/\n  pod 'One', :path => 'libs/one'\nend\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "if name !~ /; pod 'Fake', path: 'libs\\/fake'/\n  pod 'One', :path => 'libs/one'\nend\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"),
        "case name\nwhen /; pod 'Fake', path: 'libs\\/fake'/\n  pod 'One', :path => 'libs/one'\nend\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("reads an in-root dot-dot path and a podspec local declaration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-dotdot-"));
    try {
      for (const dir of ["local", "spec", "vendor"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
      }
      fs.writeFileSync(path.join(root, "local", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "spec", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'Local', path: 'vendor/../local'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "Podfile"), "pod 'Spec', :podspec => 'spec/Spec.podspec'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("does not scan the literal prefix of a computed path or podspec option", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pods-computed-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "Mod.swift"), "public let value = 1\n");
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', path: 'libs/one'.sub('one', 'two')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', :podspec => 'libs/one/One.podspec'.sub('one', 'two')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', path: 'libs/one' + '/sub'\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', path: 'libs/one'\n  .sub('one', 'two')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod 'One', :podspec => 'libs/one/One.podspec'\n  .sub('one', 'two')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod('One', path: 'libs/one'\n  .sub('one', 'two'))\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "Podfile"),
        "pod('One', path: 'libs/one')\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

});
