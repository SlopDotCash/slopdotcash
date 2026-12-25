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

describe("shellWrites mobile or device tools", () => {
  it("counts the file a mobile or device tool writes", () => {
    expect(shellWrites("adb pull /sdcard/shot.png gen/shot.png", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("adb pull /sdcard/Download/report.pdf", "/repo")).toEqual(["/repo/report.pdf"]);
    expect(shellWrites("adb bugreport gen/bugreport.zip", "/repo")).toEqual(["/repo/gen/bugreport.zip"]);
    expect(shellWrites("adb backup -f gen/backup.ab -apk com.example.app", "/repo")).toEqual(["/repo/gen/backup.ab"]);
    expect(shellWrites("fastboot fetch boot gen/boot.img", "/repo")).toEqual(["/repo/gen/boot.img"]);
    expect(shellWrites("scrcpy --record gen/screen.mp4", "/repo")).toEqual(["/repo/gen/screen.mp4"]);
    expect(shellWrites("xcrun simctl io booted screenshot gen/shot.png", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("xcrun simctl io booted recordVideo gen/clip.mov", "/repo")).toEqual(["/repo/gen/clip.mov"]);
    expect(shellWrites("xcrun xctrace record --template 'Time Profiler' --output gen/trace.trace --launch -- ./app", "/repo")).toEqual(["/repo/gen/trace.trace"]);
    expect(shellWrites("apktool d gen/app.apk -o gen/decoded", "/repo")).toEqual(["/repo/gen/decoded"]);
    expect(shellWrites("apktool b gen/decoded -o gen/rebuilt.apk", "/repo")).toEqual(["/repo/gen/rebuilt.apk"]);
    expect(shellWrites("jadx -d gen/sources gen/app.apk", "/repo")).toEqual(["/repo/gen/sources"]);
    expect(shellWrites("bundletool build-apks --bundle=gen/app.aab --output=gen/app.apks", "/repo")).toEqual(["/repo/gen/app.apks"]);
    expect(shellWrites("apksigner sign --ks key.jks --out gen/signed.apk gen/unsigned.apk", "/repo")).toEqual(["/repo/gen/signed.apk"]);
    expect(shellWrites("zipalign -f 4 gen/unsigned.apk gen/aligned.apk", "/repo")).toEqual(["/repo/gen/aligned.apk"]);
    expect(shellWrites("aapt2 link -o gen/app.apk --manifest AndroidManifest.xml", "/repo")).toEqual(["/repo/gen/app.apk"]);
    expect(shellWrites("d8 --output gen/classes.zip gen/classes.jar", "/repo")).toEqual(["/repo/gen/classes.zip"]);
    expect(shellWrites("sudo adb pull /sdcard/shot.png gen/shot.png", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("cd gen && jadx -d sources app.apk", "/repo")).toEqual(["/repo/gen/sources"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("adb shell ls /sdcard/", "/repo")).toEqual([]);
    expect(shellWrites("adb push gen/app.apk /sdcard/", "/repo")).toEqual([]);
    expect(shellWrites("adb install gen/app.apk", "/repo")).toEqual([]);
    expect(shellWrites("fastboot flash boot gen/boot.img", "/repo")).toEqual([]);
    expect(shellWrites("scrcpy", "/repo")).toEqual([]);
    expect(shellWrites("xcrun simctl list devices", "/repo")).toEqual([]);
    expect(shellWrites("apksigner verify gen/app.apk", "/repo")).toEqual([]);
  });
});
