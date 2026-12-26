import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("shellWrites mobile-device", () => {
  it("counts the file a mobile or device tool writes, and only that file", () => {
    expect(shellWrites("adb pull /sdcard/Download/report.txt gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("scrcpy --record gen/screen.mp4", "/repo")).toEqual(["/repo/gen/screen.mp4"]);
    expect(shellWrites("idevicescreenshot gen/screen.png", "/repo")).toEqual(["/repo/gen/screen.png"]);
    expect(shellWrites("idevicebackup2 backup gen/backup", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("bundletool build-apks --bundle=app.aab --output=gen/app.apks", "/repo")).toEqual(["/repo/gen/app.apks"]);
    expect(shellWrites("apksigner sign --ks keystore.jks --out gen/signed.apk app.apk", "/repo")).toEqual(["/repo/gen/signed.apk"]);
    expect(shellWrites("zipalign -f 4 app.apk gen/aligned.apk", "/repo")).toEqual(["/repo/gen/aligned.apk"]);
    expect(shellWrites("aapt2 link -o gen/app.apk resources.zip", "/repo")).toEqual(["/repo/gen/app.apk"]);
    expect(shellWrites("apktool b app -o gen/app.apk", "/repo")).toEqual(["/repo/gen/app.apk"]);
    expect(shellWrites("jadx -d gen/sources app.apk", "/repo")).toEqual(["/repo/gen/sources"]);
    expect(shellWrites("d2j-dex2jar -o gen/classes.jar classes.dex", "/repo")).toEqual(["/repo/gen/classes.jar"]);
    expect(shellWrites("baksmali disassemble classes.dex -o gen/smali", "/repo")).toEqual(["/repo/gen/smali"]);
    expect(shellWrites("smali assemble smali -o gen/classes.dex", "/repo")).toEqual(["/repo/gen/classes.dex"]);
    expect(shellWrites("xcrun simctl io booted screenshot gen/screen.png", "/repo")).toEqual(["/repo/gen/screen.png"]);
    expect(shellWrites("idb screenshot gen/screen.png", "/repo")).toEqual(["/repo/gen/screen.png"]);
    expect(shellWrites("eas build --local --output gen/app.apk", "/repo")).toEqual(["/repo/gen/app.apk"]);
    expect(shellWrites("hermes -emit-binary -out gen/index.hbc index.js", "/repo")).toEqual(["/repo/gen/index.hbc"]);
    expect(shellWrites("react-native bundle --bundle-output gen/index.bundle --assets-dest gen/assets", "/repo")).toEqual(["/repo/gen/index.bundle", "/repo/gen/assets"]);
    expect(shellWrites("adb push gen/report.txt /sdcard/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("adb devices", "/repo")).toEqual([]);
    expect(shellWrites("scrcpy --record -", "/repo")).toEqual([]);
    expect(shellWrites("scrcpy --record /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("scrcpy --record https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("scrcpy --record $OUT", "/repo")).toEqual([]);
    expect(shellWrites("scrcpy --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
