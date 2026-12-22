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

describe("shellWrites mobile and device tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a mobile or device tool writes, and nothing for list, search, verify, restore, help or neighbouring-family runs", () => {
    expect(shellWrites("frida -U -f com.example.app -l gen/hook.js -o gen/frida.log", "/repo")).toEqual(["/repo/gen/frida.log"]);
    expect(shellWrites("frida -U -n com.example.app --output gen/frida.log", "/repo")).toEqual(["/repo/gen/frida.log"]);
    expect(shellWrites("frida -U -f com.example.app -l gen/hook.js", "/repo")).toEqual([]);
    expect(shellWrites("frida-ps -Uai", "/repo")).toEqual([]);
    expect(shellWrites("frida-trace -U -f com.example.app -i open*", "/repo")).toEqual(["/repo/__handlers__"]);
    expect(shellWrites("frida-trace -U -n com.example.app -j javax.crypto.Cipher!getInstance", "/repo")).toEqual(["/repo/__handlers__"]);
    expect(shellWrites("frida-trace -i malloc -i free ./gen/target", "/repo")).toEqual(["/repo/__handlers__"]);
    expect(shellWrites("frida-trace -U -f com.example.app", "/repo")).toEqual([]);
    expect(shellWrites("frida-compile gen/agent.ts -o gen/agent.js", "/repo")).toEqual(["/repo/gen/agent.js"]);
    expect(shellWrites("frida-compile gen/agent.ts --output gen/agent.js -w", "/repo")).toEqual(["/repo/gen/agent.js"]);
    expect(shellWrites("frida-compile gen/agent.ts", "/repo")).toEqual([]);
    expect(shellWrites("idevicescreenshot gen/shot.tiff", "/repo")).toEqual(["/repo/gen/shot.tiff"]);
    expect(shellWrites("idevicescreenshot -u 00008030-0000111ABC000DEF gen/shot.tiff", "/repo")).toEqual(["/repo/gen/shot.tiff"]);
    expect(shellWrites("idevicescreenshot", "/repo")).toEqual([]);
    expect(shellWrites("idevicesyslog -o gen/device.log", "/repo")).toEqual(["/repo/gen/device.log"]);
    expect(shellWrites("idevicesyslog --output gen/device.log -p MyApp", "/repo")).toEqual(["/repo/gen/device.log"]);
    expect(shellWrites("idevicesyslog archive gen/device.logarchive", "/repo")).toEqual(["/repo/gen/device.logarchive"]);
    expect(shellWrites("idevicesyslog -p MyApp", "/repo")).toEqual([]);
    expect(shellWrites("idevicesyslog pidlist", "/repo")).toEqual([]);
    expect(shellWrites("idevicebackup2 backup gen/backup", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("idevicebackup2 backup --full gen/backup", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("idevicebackup2 -u 00008030-0000111ABC000DEF backup gen/backup", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("idevicebackup2 unback gen/backup", "/repo")).toEqual(["/repo/gen/backup/_unback_"]);
    expect(shellWrites("idevicebackup2 restore gen/backup", "/repo")).toEqual([]);
    expect(shellWrites("idevicebackup2 info gen/backup", "/repo")).toEqual([]);
    expect(shellWrites("idevicebackup2 list gen/backup", "/repo")).toEqual([]);
    expect(shellWrites("ideviceinstaller -a com.example.app -o copy=gen/archives", "/repo")).toEqual(["/repo/gen/archives"]);
    expect(shellWrites("ideviceinstaller -a com.example.app -o app_only -o copy=gen/archives", "/repo")).toEqual(["/repo/gen/archives"]);
    expect(shellWrites("ideviceinstaller -l -o xml", "/repo")).toEqual([]);
    expect(shellWrites("ideviceinstaller -i gen/app.ipa", "/repo")).toEqual([]);
    expect(shellWrites("ideviceinstaller -U com.example.app", "/repo")).toEqual([]);
    expect(shellWrites("avdmanager create avd -n test -k \"system-images;android-35;google_apis;x86_64\" -p gen/avd", "/repo")).toEqual(["/repo/gen/avd"]);
    expect(shellWrites("avdmanager create avd --name test --package \"system-images;android-35;google_apis;x86_64\" --path gen/avd", "/repo")).toEqual(["/repo/gen/avd"]);
    expect(shellWrites("avdmanager move avd -n test -p gen/avd2", "/repo")).toEqual(["/repo/gen/avd2"]);
    expect(shellWrites("avdmanager create avd -n test -k \"system-images;android-35;google_apis;x86_64\"", "/repo")).toEqual([]);
    expect(shellWrites("avdmanager list avd", "/repo")).toEqual([]);
    expect(shellWrites("avdmanager delete avd -n test", "/repo")).toEqual([]);
    expect(shellWrites("sdkmanager --sdk_root=gen/sdk platform-tools", "/repo")).toEqual(["/repo/gen/sdk"]);
    expect(shellWrites("sdkmanager --sdk_root=gen/sdk --update", "/repo")).toEqual(["/repo/gen/sdk"]);
    expect(shellWrites("sdkmanager --sdk_root gen/sdk platforms;android-35", "/repo")).toEqual(["/repo/gen/sdk"]);
    expect(shellWrites("sdkmanager --sdk_root=gen/sdk --list", "/repo")).toEqual([]);
    expect(shellWrites("sdkmanager --sdk_root=gen/sdk --uninstall platform-tools", "/repo")).toEqual([]);
    expect(shellWrites("sdkmanager --licenses --sdk_root=gen/sdk", "/repo")).toEqual(["/repo/gen/sdk"]);
    expect(shellWrites("sdkmanager platform-tools", "/repo")).toEqual([]);
    expect(shellWrites("apkeep -a com.example.app gen/apks", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("apkeep -a org.mozilla.fennec_fdroid -d f-droid gen/apks", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("apkeep -l -a org.mozilla.fennec_fdroid -d f-droid", "/repo")).toEqual([]);
    expect(shellWrites("gplaycli -d com.example.app -f gen/apks -y", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("gplaycli --download com.example.app --folder gen/apks", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("gplaycli -u gen/apks -y", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("gplaycli -l gen/apks", "/repo")).toEqual([]);
    expect(shellWrites("gplaycli -s example", "/repo")).toEqual([]);
    expect(shellWrites("gplaycli -d com.example.app", "/repo")).toEqual([]);
    expect(shellWrites("gplaydl download com.example.app -o gen/apks", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("gplaydl download com.example.app", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("gplaydl download com.example.app --version 123 -o gen/apks", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("gplaydl search example", "/repo")).toEqual([]);
    expect(shellWrites("download-apk download com.example.app --out gen/apks", "/repo")).toEqual(["/repo/gen/apks"]);
    expect(shellWrites("download-apk download com.example.app", "/repo")).toEqual(["/repo/apps"]);
    expect(shellWrites("download-apk search firefox", "/repo")).toEqual([]);
    expect(shellWrites("uber-apk-signer -a gen/app.apk -o gen/signed", "/repo")).toEqual(["/repo/gen/signed"]);
    expect(shellWrites("uber-apk-signer --apks gen/app.apk --out gen/signed", "/repo")).toEqual(["/repo/gen/signed"]);
    expect(shellWrites("uber-apk-signer -a gen/app.apk --onlyVerify", "/repo")).toEqual([]);
    expect(shellWrites("uber-apk-signer -a gen/app.apk -o gen/signed --dryRun", "/repo")).toEqual([]);
    expect(shellWrites("apksigcopier copy gen/signed.apk gen/unsigned.apk gen/out.apk", "/repo")).toEqual(["/repo/gen/out.apk"]);
    expect(shellWrites("apksigcopier extract gen/signed.apk gen/meta", "/repo")).toEqual(["/repo/gen/meta"]);
    expect(shellWrites("apksigcopier patch gen/meta gen/unsigned.apk gen/out.apk", "/repo")).toEqual(["/repo/gen/out.apk"]);
    expect(shellWrites("apksigcopier compare gen/one.apk gen/two.apk", "/repo")).toEqual([]);
    expect(shellWrites("enjarify gen/app.apk -o gen/app.jar", "/repo")).toEqual(["/repo/gen/app.jar"]);
    expect(shellWrites("enjarify gen/app.apk", "/repo")).toEqual(["/repo/app-enjarify.jar"]);
    expect(shellWrites("enjarify --output gen/app.jar gen/classes.dex", "/repo")).toEqual(["/repo/gen/app.jar"]);
    expect(shellWrites("mksdcard -l mySdCard 1024M gen/sdcard.img", "/repo")).toEqual(["/repo/gen/sdcard.img"]);
    expect(shellWrites("mksdcard 1024M gen/sdcard.img", "/repo")).toEqual(["/repo/gen/sdcard.img"]);
    expect(shellWrites("lpunpack gen/super.img gen/partitions", "/repo")).toEqual(["/repo/gen/partitions"]);
    expect(shellWrites("lpunpack -p system gen/super.img gen/partitions", "/repo")).toEqual(["/repo/gen/partitions"]);
    expect(shellWrites("lpunpack gen/super.img", "/repo")).toEqual([]);
    expect(shellWrites("lpmake --device-size=auto --partition=system:readonly:1073741824 --output gen/super.img", "/repo")).toEqual(["/repo/gen/super.img"]);
    expect(shellWrites("lpmake -d auto -p system:readonly:1073741824 -o gen/super.img", "/repo")).toEqual(["/repo/gen/super.img"]);
    expect(shellWrites("ifuse gen/mount", "/repo")).toEqual(["/repo/gen/mount"]);
    expect(shellWrites("ifuse --documents com.example.app gen/mount", "/repo")).toEqual(["/repo/gen/mount"]);
    expect(shellWrites("profgen extractProfile --apk gen/app.apk --output-dex-metadata gen/app.dm --profile-format V0_1_5_S", "/repo")).toEqual(["/repo/gen/app.dm"]);
    expect(shellWrites("profgen --apk gen/app.apk --output gen/baseline.prof --output-meta gen/baseline.profm", "/repo")).toEqual(["/repo/gen/baseline.prof","/repo/gen/baseline.profm"]);
    expect(shellWrites("hbc-disassembler gen/index.android.bundle gen/out.hasm", "/repo")).toEqual(["/repo/gen/out.hasm"]);
    expect(shellWrites("hbc-disassembler gen/index.android.bundle", "/repo")).toEqual([]);
    expect(shellWrites("hbc-decompiler gen/index.android.bundle gen/out.js", "/repo")).toEqual(["/repo/gen/out.js"]);
    expect(shellWrites("hbc-decompiler gen/index.android.bundle", "/repo")).toEqual([]);
    expect(shellWrites("reflutter gen/main.apk", "/repo")).toEqual(["/repo/release.RE.apk"]);
    expect(shellWrites("reflutter", "/repo")).toEqual([]);
    expect(shellWrites("frida --help", "/repo")).toEqual([]);
    expect(shellWrites("sdkmanager --help", "/repo")).toEqual([]);
  });
});
