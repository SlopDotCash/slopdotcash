import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("maven modules discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Maven modules from pom.xml and ignores commented and profile modules", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-"));
    try {
      for (const mod of ["one", "two", "ghost", "profiled"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project>\n  <!-- <modules><module>libs/ghost</module></modules> -->\n  <modules>\n    <module>libs/one</module>\n    <module>libs/two</module>\n  </modules>\n  <profiles><profile><modules><module>libs/profiled</module></modules></profile></profiles>\n</project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.mkdirSync(path.join(root, "libs", "one", "sub", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "sub", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pom.xml"), "<project><modules><module>sub</module><module>sub</module></modules></project>\n");
      fs.writeFileSync(path.join(root, "pom.xml"), "<project>\n  <modules><module><![CDATA[libs/one]]></module></modules>\n  <m:modules><m:module>libs/two</m:module><module>${module.dir}</module><module>/abs/ghost</module><module>../ghost</module></m:modules>\n  <profiles><profile><modules><module>libs/profiled</module></modules></profile></profiles>\n</project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.rmSync(path.join(root, "pom.xml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads modules tags with whitespace and numeric character references in module paths", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-ws-"));
    try {
      for (const mod of ["one", "app"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules ><module >libs/one</module><module>libs/&#97;pp</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      for (const mod of ["a&amp;b", "a&lt;b"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules><module><![CDATA[libs/a&amp;b]]></module><module>libs/a&amp;lt;b</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps modules from an activeByDefault profile and drops other profiles", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-default-profile-"));
    try {
      for (const mod of ["sub", "other"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><profiles>"
        + "<profile><activation><activeByDefault>true</activeByDefault></activation><modules><module>sub</module></modules></profile>"
        + "<profile><modules><module>other</module></modules></profile>"
        + "</profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not scan a Maven module whose src/main is a symlink outside the root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-symlink-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-outside-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.mkdirSync(path.join(outside, "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(outside, "kotlin", "Evil.kt"), "fun evil() {}\n");
      fs.mkdirSync(path.join(root, "libs", "evil", "src"), { recursive: true });
      fs.symlinkSync(outside, path.join(root, "libs", "evil", "src", "main"), "dir");
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules><module>libs/one</module><module>libs/evil</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it("resolves parent-relative and property modules, ignores plugin modules and an escaping pom symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-parent-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-outside-"));
    try {
      for (const pkg of ["libs/one", "libs/two", "libs/three", "libs/pluginonly"]) {
        fs.mkdirSync(path.join(root, pkg, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, pkg, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><properties><mod.dir>libs/three</mod.dir></properties><modules><module>libs/one</module><module>${mod.dir}</module></modules><build><plugins><plugin><configuration><modules><module>libs/pluginonly</module></modules></configuration></plugin></plugins></build></project>\n");
      fs.writeFileSync(path.join(root, "libs", "one", "pom.xml"), "<project><modules><module>../two</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(3);
      fs.writeFileSync(path.join(outside, "pom.xml"), "<project><modules><module>libs/pluginonly</module></modules></project>\n");
      fs.rmSync(path.join(root, "pom.xml"));
      fs.symlinkSync(path.join(outside, "pom.xml"), path.join(root, "pom.xml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("resolves chained same-pom properties and skips a property cycle", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-chained-"));
    try {
      for (const pkg of ["libs/one", "libs/cycle"]) {
        fs.mkdirSync(path.join(root, pkg, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, pkg, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><properties><base.dir>libs</base.dir><mod.dir>${base.dir}/one</mod.dir><loop.a>${loop.b}</loop.a><loop.b>${loop.a}</loop.b></properties><modules><module>${mod.dir}</module><module>${loop.a}</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("keeps base behaviour for a non-Maven symlinked src dir while guarding Maven modules", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-scope-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-scope-outside-"));
    try {
      fs.writeFileSync(path.join(outside, "Main.kt"), "fun main() {}\n");
      fs.symlinkSync(outside, path.join(root, "src"), "dir");
      fs.mkdirSync(path.join(root, "libs", "one", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules><module>libs/one</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
  it("resolves an explicit pom.xml module and concatenated CDATA, ignoring description CDATA", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-cdata-"));
    try {
      for (const pkg of ["libs/app", "libs/other", "docs/sample"]) {
        fs.mkdirSync(path.join(root, pkg, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, pkg, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><description><![CDATA[Example: <modules><module>docs/sample</module></modules>]]></description><modules><module>libs/app/pom.xml</module><module>libs/<![CDATA[other]]></module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("keeps modules when a CDATA description contains build markup", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-cdata-build-"));
    try {
      fs.mkdirSync(path.join(root, "mod-a", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "mod-a", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><description><![CDATA[<build> example]]></description><modules><module>mod-a</module></modules><build><plugins/></build></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a same-named property inside a plugin configuration block", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-plugin-props-"));
    try {
      for (const mod of ["one", "other"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><properties><mod.dir>libs/one</mod.dir></properties><modules><module>${mod.dir}</module></modules><build><plugins><plugin><configuration><properties><mod.dir>libs/other</mod.dir></properties></configuration></plugin></plugins></build></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("resolves a nested module through a property inherited from the parent pom", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-inherited-props-"));
    try {
      for (const mod of ["libs/libs/three", "libs/libs/four"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><properties><mod.dir>libs/three</mod.dir></properties><modules><module>libs</module></modules></project>\n");
      fs.writeFileSync(path.join(root, "libs", "pom.xml"), "<project><modules><module>${mod.dir}</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "libs", "pom.xml"), "<project><properties><mod.dir>libs/four</mod.dir></properties><modules><module>${mod.dir}</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("discovers a module declared through the built-in basedir property", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-basedir-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src", "main"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules><module>${project.basedir}/libs/one</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules><module>${pom.basedir}/libs/one</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("decodes numeric references in property values and keeps modules past a CDATA comment opener", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-xml-text-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "app", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "app", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "libs", "app", "pom.xml"), "<project><artifactId>app</artifactId></project>\n");
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><properties><mod.dir>libs/&#97;pp</mod.dir></properties><modules><module>${mod.dir}</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><description><![CDATA[Example opener: <!--]]></description><modules><module>libs/app</module></modules><!-- trailing comment --></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><!-- <![CDATA[libs/app]]> --><modules><module>libs/app</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><properties><mod.dir><![CDATA[libs/&#97;pp]]></mod.dir></properties><modules><module>${mod.dir}</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("reads modules and module tags carrying attributes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-attrs-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), '<project><modules xmlns="urn:example"><module data-kind="lib">libs/one</module><module>libs/two</module></modules></project>\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores module markup inside an XML processing instruction", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-pi-"));
    try {
      for (const mod of ["evil", "app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"),
        "<project>\n  <?audit <modules><module>evil</module></modules> ?>\n  <modules><module>app</module></modules>\n</project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("refuses an oversized pom.xml instead of reading it whole", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-oversized-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"),
        "<project><!--" + "x".repeat(1048576) + "--><modules><module>libs/one</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(path.join(root, "pom.xml"),
        "<project><modules><module>libs/one</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("resolves a property declared with a namespace-prefixed name", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-nsprop-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"),
        '<project xmlns:m="urn:maven">\n  <m:properties><m:mod.dir>libs/one</m:mod.dir></m:properties>\n  <m:modules><m:module>${mod.dir}</m:module></m:modules>\n</project>\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("keeps modules from a profile whose activeByDefault is CDATA true", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-cdata-profile-"));
    try {
      for (const mod of ["sub", "other"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><profiles>"
        + "<profile><activation><activeByDefault><![CDATA[true]]></activeByDefault></activation><modules><module>sub</module></modules></profile>"
        + "<profile><activation><activeByDefault><![CDATA[false]]></activeByDefault></activation><modules><module>other</module></modules></profile>"
        + "</profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers a module whose tag attributes contain a quoted greater-than", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-attr-gt-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "one", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "one", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"),
        '<project><modules data-y="c>d"><module data-x="a>b">libs/one</module></modules></project>\n');
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("honours attributes on profiles, profile and properties tags", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-attr-tags-"));
    try {
      for (const mod of ["libs/one", "libs/two", "other"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project>"
        + '<properties data-x="1"><mod.dir data-z="9">libs/one</mod.dir><two.dir>libs/two</two.dir></properties>'
        + '<profiles data-x="1">'
        + '<profile data-y="2"><activation><activeByDefault>true</activeByDefault></activation><modules><module>${mod.dir}</module><module>${two.dir}</module></modules></profile>'
        + '<profile data-y="3"><activation><activeByDefault>false</activeByDefault></activation><modules><module>other</module></modules></profile>'
        + "</profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("an activeByDefault property does not activate a profile without activation", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-abd-property-"));
    try {
      for (const mod of ["extra", "sub"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      const pom = path.join(root, "pom.xml");
      fs.writeFileSync(pom, "<project><profiles><profile><properties><activeByDefault>true</activeByDefault></properties><modules><module>extra</module></modules></profile></profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pom, "<project><profiles><profile><activation><activeByDefault>false</activeByDefault></activation><properties><activeByDefault>true</activeByDefault></properties><modules><module>extra</module></modules></profile></profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pom, "<project><profiles><profile><activation><activeByDefault>true</activeByDefault></activation><modules><module>sub</module></modules></profile></profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores plugin modules behind nested build markup in plugin configuration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-nested-build-"));
    try {
      for (const mod of ["libs/real", "libs/pluginonly"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"),
        "<project><modules><module>libs/real</module></modules>" +
        "<build><plugins><plugin><configuration><build><x>1</x></build></configuration></plugin></plugins>" +
        "<modules><module>libs/pluginonly</module></modules></build></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("ignores a modules block nested inside a non-structural element", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-nested-modules-"));
    try {
      for (const mod of ["evil", "app"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><description><modules><module>evil</module></modules></description><modules><module>app</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><profiles><profile><activation><activeByDefault>true</activeByDefault></activation><description><modules><module>evil</module></modules></description><modules><module>app</module></modules></profile></profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("revisits a shared aggregator pom reached with different inherited properties", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-shared-agg-"));
    try {
      for (const sub of ["from-a", "from-b"]) {
        fs.mkdirSync(path.join(root, "agg", sub, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "agg", sub, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "agg", "pom.xml"), "<project><modules><module>${sub}</module></modules></project>\n");
      for (const [parent, sub] of [["a", "from-a"], ["b", "from-b"]]) {
        fs.mkdirSync(path.join(root, parent), { recursive: true });
        fs.writeFileSync(path.join(root, parent, "pom.xml"),
          `<project><properties><sub>${sub}</sub></properties><modules><module>../agg</module></modules></project>\n`);
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><modules><module>a</module><module>b</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  it("does not let CDATA activation markup in a property activate a profile", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-cdata-activation-"));
    try {
      for (const mod of ["sub", "other"]) {
        fs.mkdirSync(path.join(root, mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      const pom = path.join(root, "pom.xml");
      fs.writeFileSync(pom, "<project><profiles>"
        + "<profile><properties><note><![CDATA[<activation><activeByDefault>true</activeByDefault></activation>]]></note></properties><modules><module>sub</module></modules></profile>"
        + "</profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      fs.writeFileSync(pom, "<project><profiles>"
        + "<profile><activation><activeByDefault><![CDATA[true]]></activeByDefault></activation><modules><module>other</module></modules></profile>"
        + "</profiles></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("stays fast on a pom with thousands of modules blocks", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-many-blocks-"));
    try {
      fs.mkdirSync(path.join(root, "app", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "app", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"),
        `<project>${"<modules><module>app</module></modules>".repeat(8000)}</project>\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  it("resolves a module through a property named like a structural section", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-section-property-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "app", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "app", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      for (const name of ["build", "reporting", "pluginManagement", "profiles"]) {
        fs.writeFileSync(path.join(root, "pom.xml"),
          `<project><properties><${name}>libs/app</${name}></properties><modules><module>\${${name}}</module></modules></project>\n`);
        expect(auditExternalServices(root).scannedFiles).toBe(1);
      }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("stays fast on a pom with thousands of unclosed modules tags", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-unclosed-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "app", "src", "main", "kotlin"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "app", "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      fs.writeFileSync(path.join(root, "pom.xml"),
        `<project>${"<modules>".repeat(32000)}<modules><module>libs/app</module></modules></project>\n`);
      const started = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      expect(Date.now() - started).toBeLessThan(2000);
      fs.writeFileSync(path.join(root, "pom.xml"),
        `<project>${"<modules>".repeat(32000)}</project>\n`);
      const startedUnclosed = Date.now();
      expect(auditExternalServices(root).scannedFiles).toBe(0);
      expect(Date.now() - startedUnclosed).toBeLessThan(2000);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it("lets an active profile property win over the project property regardless of document order", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-maven-profile-props-"));
    try {
      for (const mod of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "libs", mod, "src", "main", "kotlin"), { recursive: true });
        fs.writeFileSync(path.join(root, "libs", mod, "src", "main", "kotlin", "Main.kt"), "fun main() {}\n");
      }
      fs.writeFileSync(path.join(root, "pom.xml"), "<project><profiles>"
        + "<profile><activation><activeByDefault>true</activeByDefault></activation><properties><mod.dir>libs/two</mod.dir></properties></profile>"
        + "</profiles><properties><mod.dir>libs/one</mod.dir></properties>"
        + "<modules><module>${mod.dir}</module></modules></project>\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
      fs.rmSync(path.join(root, "libs", "two"), { recursive: true, force: true });
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
