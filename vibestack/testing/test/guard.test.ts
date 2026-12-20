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

// Option spellings follow the tools' own documentation: jadx naming its
// output directory with -d, -ds and -dr (https://github.com/skylot/jadx),
// CFR writing a whole jar to --outputdir and Vineflower taking its
// destination as the last operand (https://github.com/leibnitz27/cfr,
// https://github.com/Vineflower/vineflower), ilspycmd decompiling a
// project to -o (https://github.com/icsharpcode/ILSpy), and binwalk
// extracting known types into _<file>.extracted with -e while foremost
// carves into the -o directory (https://manpages.ubuntu.com/manpages/noble/man1/binwalk.1.html).
describe("shellWrites decompiler tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a decompiler, disassembler or binary-extraction tool writes", () => {
    const cases: [string, string[]][] = [
    ["jadx -d gen/out app.apk", ["/repo/gen/out"]],
    ["jadx --output-dir=gen/out app.apk", ["/repo/gen/out"]],
    ["jadx -dgen/out app.apk", ["/repo/gen/out"]],
    ["jadx -ds gen/src -dr gen/res app.apk", ["/repo/gen/src", "/repo/gen/res"]],
    ["jadx --output-dir-src gen/src --no-res app.apk", ["/repo/gen/src"]],
    ["jadx -j 4 -m simple -d gen/out app.apk", ["/repo/gen/out"]],
    ["jadx app.apk", ["/repo/sources", "/repo/resources"]],
    ["jadx --no-res app.apk", ["/repo/sources"]],
    ["jadx -r -s app.apk", []],
    ["jadx --single-class com.example.Main --single-class-output gen/Main.java app.apk", ["/repo/gen/Main.java"]],
    ["jadx --single-class --help -d gen/out app.apk", ["/repo/gen/out"]],
    ["jadx plugins list", []],
    ["jadx --help", []],
    ["jadx --version", []],
    ["jadx -d $HOME/out app.apk", []],
    ["jadx -d https://example.com/out app.apk", []],
    ["apktool d -o gen/out app.apk", ["/repo/gen/out"]],
    ["apktool decode app.apk -o gen/out", ["/repo/gen/out"]],
    ["apktool d app.apk", ["/repo/app"]],
    ["apktool d -s -r -f gen/app.apk", ["/repo/app"]],
    ["apktool b gen/out -o gen/patched.apk", ["/repo/gen/patched.apk"]],
    ["apktool build gen/out", []],
    ["apktool if framework.apk", []],
    ["apktool empty-framework-dir", []],
    ["apktool --help", []],
    ["baksmali disassemble classes.dex -o gen/smali", ["/repo/gen/smali"]],
    ["baksmali d -a 34 classes.dex", ["/repo/out"]],
    ["baksmali classes.dex", ["/repo/out"]],
    ["baksmali list classes classes.dex", []],
    ["baksmali disassemble --help classes.dex", []],
    ["smali assemble gen/smali -o gen/classes.dex", ["/repo/gen/classes.dex"]],
    ["smali a gen/smali", ["/repo/out.dex"]],
    ["smali gen/smali", ["/repo/out.dex"]],
    ["dex2jar app.apk -o gen/app.jar", ["/repo/gen/app.jar"]],
    ["dex2jar app.apk", ["/repo/app-dex2jar.jar"]],
    ["d2j-dex2jar -f classes.dex", ["/repo/classes-dex2jar.jar"]],
    ["d2j-dex2jar -e gen/errors.txt app.apk", ["/repo/app-dex2jar.jar", "/repo/gen/errors.txt"]],
    ["d2j-jar2dex app.jar -o gen/app.dex", ["/repo/gen/app.dex"]],
    ["d2j-jar2dex app.jar", ["/repo/app-jar2dex.dex"]],
    ["d2j-baksmali classes.dex -o gen/smali", ["/repo/gen/smali"]],
    ["d2j-baksmali classes.dex", ["/repo/classes-out"]],
    ["cfr app.jar --outputdir gen/out", ["/repo/gen/out"]],
    ["cfr --outputdir=gen/out app.jar", ["/repo/gen/out"]],
    ["cfr app.jar", []],
    ["procyon app.jar -o gen/out", ["/repo/gen/out"]],
    ["procyon --output-directory gen/out app.jar", ["/repo/gen/out"]],
    ["procyon app.jar", []],
    ["jd-cli app.jar -od gen/out", ["/repo/gen/out"]],
    ["jd-cli app.jar -oc", []],
    ["fernflower app.jar gen/out", ["/repo/gen/out"]],
    ["fernflower -dgs=1 app.jar gen/out", ["/repo/gen/out"]],
    ["vineflower app.jar gen/out", ["/repo/gen/out"]],
    ["vineflower app.jar", []],
    ["quiltflower app.jar gen/out", ["/repo/gen/out"]],
    ["java -jar cfr-0.152.jar app.jar --outputdir gen/out", ["/repo/gen/out"]],
    ["java -jar vineflower-1.11.jar app.jar gen/out", ["/repo/gen/out"]],
    ["java -cp fernflower.jar org.jetbrains.java.decompiler.main.decompiler.ConsoleDecompiler -dgs=1 app.jar gen/out", ["/repo/gen/out"]],
    ["java -jar procyon-decompiler-0.6.0.jar app.jar -o gen/out", ["/repo/gen/out"]],
    ["java -jar unknown-tool.jar app.jar gen/out", []],
    ["ilspycmd -p -o gen/out app.dll", ["/repo/gen/out"]],
    ["ilspycmd --outputdir=gen/out app.dll", ["/repo/gen/out"]],
    ["ilspycmd app.dll", []],
    ["monodis --output=gen/out.txt app.dll", ["/repo/gen/out.txt"]],
    ["monodis app.dll", []],
    ["ikdasm /out:gen/out.il app.dll", ["/repo/gen/out.il"]],
    ["ikdasm app.dll", []],
    ["dumpbin /OUT:gen/out.txt /DISASM app.exe", ["/repo/gen/out.txt"]],
    ["dumpbin /HEADERS app.exe", []],
    ["uncompyle6 -o gen/out.py app.pyc", ["/repo/gen/out.py"]],
    ["uncompyle6 app.pyc", []],
    ["decompyle3 --output gen/out app.pyc", ["/repo/gen/out"]],
    ["pycdc app.pyc", []],
    ["pycdas app.pyc", []],
    ["pyinstxtractor app.exe", ["/repo/app.exe_extracted"]],
    ["python3 -m uncompyle6 -o gen/out.py app.pyc", ["/repo/gen/out.py"]],
    ["analyzeHeadless gen/project App -import app.bin", ["/repo/gen/project"]],
    ["analyzeHeadless gen/project App -import app.bin -log gen/headless.log -scriptlog gen/script.log", ["/repo/gen/project", "/repo/gen/headless.log", "/repo/gen/script.log"]],
    ["analyzeHeadless gen/project App -process -postScript Export.java gen/export.txt", ["/repo/gen/project"]],
    ["ghidraRun app.bin", []],
    ["r2 -w gen/app", ["/repo/gen/app"]],
    ["r2 gen/app", []],
    ["radare2 -a arm -b 64 -w gen/app", ["/repo/gen/app"]],
    ["rizin --write gen/app", ["/repo/gen/app"]],
    ["rizin gen/app", []],
    ["rabin2 -I app", []],
    ["rz-bin -I app", []],
    ["rahash2 -a sha256 app", []],
    ["rz-hash -a sha256 app", []],
    ["rasm2 -a x86 -o gen/out.bin 'mov eax, 1'", ["/repo/gen/out.bin"]],
    ["rz-asm -a x86 -o gen/out.bin 'mov eax, 1'", ["/repo/gen/out.bin"]],
    ["rasm2 -a x86 'mov eax, 1'", []],
    ["objdump -d app", []],
    ["llvm-objdump -d app", []],
    ["eu-objdump -d app", []],
    ["readelf -a app", []],
    ["llvm-readobj --file-headers app", []],
    ["eu-readelf -h app", []],
    ["nm app", []],
    ["llvm-nm app", []],
    ["strings app", []],
    ["llvm-strings app", []],
    ["dwarfdump app", []],
    ["llvm-dwarfdump app", []],
    ["addr2line -e app 0x1234", []],
    ["llvm-symbolizer --obj=app 0x1234", []],
    ["c++filt _Z3foov", []],
    ["undname ?foo@@YAXXZ", []],
    ["pahole app", []],
    ["bloaty app", []],
    ["fls -r disk.img", []],
    ["icat disk.img 1234", []],
    ["mmls disk.img", []],
    ["yara rules.yar app", []],
    ["capa app", []],
    ["floss app", []],
    ["objcopy -O binary app.elf gen/app.bin", ["/repo/gen/app.bin"]],
    ["objcopy --only-keep-debug app gen/app.debug", ["/repo/gen/app.debug"]],
    ["objcopy --dump-section .text=gen/text.bin app gen/app.stripped", ["/repo/gen/text.bin", "/repo/gen/app.stripped"]],
    ["objcopy gen/app", ["/repo/gen/app"]],
    ["llvm-objcopy -O binary app.elf gen/app.bin", ["/repo/gen/app.bin"]],
    ["eu-objcopy app gen/app.copy", ["/repo/gen/app.copy"]],
    ["strip gen/app", ["/repo/gen/app"]],
    ["strip -s gen/app gen/lib.so", ["/repo/gen/app", "/repo/gen/lib.so"]],
    ["strip -o gen/app.stripped gen/app", ["/repo/gen/app.stripped"]],
    ["llvm-strip gen/app", ["/repo/gen/app"]],
    ["eu-strip -f gen/app.debug gen/app", ["/repo/gen/app.debug", "/repo/gen/app"]],
    ["eu-strip -o gen/app.stripped -f gen/app.debug gen/app", ["/repo/gen/app.stripped", "/repo/gen/app.debug"]],
    ["patchelf --set-rpath /opt/lib gen/app", ["/repo/gen/app"]],
    ["patchelf --set-interpreter /lib/ld.so --output gen/app.patched gen/app", ["/repo/gen/app.patched"]],
    ["patchelf --print-rpath gen/app", []],
    ["patchelf --replace-needed liba.so libb.so gen/app", ["/repo/gen/app"]],
    ["install_name_tool -change liba.dylib libb.dylib gen/app", ["/repo/gen/app"]],
    ["install_name_tool -id @rpath/libx.dylib gen/libx.dylib", ["/repo/gen/libx.dylib"]],
    ["upx gen/app", ["/repo/gen/app"]],
    ["upx -9 -o gen/app.packed gen/app", ["/repo/gen/app.packed"]],
    ["upx -d gen/app", ["/repo/gen/app"]],
    ["upx -t gen/app", []],
    ["upx -l gen/app", []],
    ["binwalk firmware.bin", []],
    ["binwalk -e firmware.bin", ["/repo/_firmware.bin.extracted"]],
    ["binwalk -Me gen/firmware.bin", ["/repo/_firmware.bin.extracted"]],
    ["binwalk -e -C gen/extracted firmware.bin", ["/repo/gen/extracted/_firmware.bin.extracted"]],
    ["binwalk -e -d 4 firmware.bin", ["/repo/_firmware.bin.extracted"]],
    ["binwalk -o 1048576 -l 65536 firmware.bin", []],
    ["binwalk -f gen/binwalk.log firmware.bin", ["/repo/gen/binwalk.log"]],
    ["binwalk --dd 'zip:zip' firmware.bin", ["/repo/_firmware.bin.extracted"]],
    ["python3 -m binwalk -e firmware.bin", ["/repo/_firmware.bin.extracted"]],
    ["foremost -i disk.img -o gen/carved", ["/repo/gen/carved"]],
    ["foremost -t jpg,png -i disk.img", ["/repo/output"]],
    ["foremost -t --dry-run -o gen/carved -i disk.img", ["/repo/gen/carved"]],
    ["scalpel disk.img -o gen/carved", ["/repo/gen/carved"]],
    ["scalpel disk.img", ["/repo/scalpel-output"]],
    ["bulk_extractor -o gen/features disk.img", ["/repo/gen/features"]],
    ["bulk_extractor -S jpeg_carve_mode=2 -o gen/features disk.img", ["/repo/gen/features"]],
    ["photorec /d gen/recovered disk.img", ["/repo/gen/recovered"]],
    ["photorec disk.img", []],
    ["testdisk disk.img", ["/repo/testdisk.log"]],
    ["testdisk /nolog disk.img", []],
    ["tsk_recover -o 2048 disk.img gen/recovered", ["/repo/gen/recovered"]],
    ["tsk_recover -e disk.img gen/recovered", ["/repo/gen/recovered"]],
    ["volatility -f mem.img -o gen/dump windows.dumpfiles", ["/repo/gen/dump"]],
    ["vol -f mem.img windows.pslist", []],
    ["vol.py -f mem.img --dump-dir=gen/dump memdump", ["/repo/gen/dump"]],
    ["yarac rules.yar gen/rules.yarc", ["/repo/gen/rules.yarc"]],
    ["yarac -d id=value rules.yar gen/rules.yarc", ["/repo/gen/rules.yarc"]],
    ["aapt2 compile gen/res -o gen/res.zip", ["/repo/gen/res.zip"]],
    ["aapt2 link -o gen/app.apk gen/res.zip", ["/repo/gen/app.apk"]],
    ["aapt2 dump badging app.apk", []],
    ["aapt package -M AndroidManifest.xml -S gen/res -F gen/app.apk", ["/repo/gen/app.apk"]],
    ["aapt package -J gen/src -M AndroidManifest.xml", ["/repo/gen/src"]],
    ["aapt dump badging app.apk", []],
    ["apksigner sign --ks key.jks --out gen/app.signed.apk app.apk", ["/repo/gen/app.signed.apk"]],
    ["apksigner sign --ks key.jks gen/app.apk", ["/repo/gen/app.apk"]],
    ["apksigner verify app.apk", []],
    ["zipalign 4 in.apk gen/out.apk", ["/repo/gen/out.apk"]],
    ["zipalign -c 4 in.apk", []],
    ["bundletool build-apks --bundle=app.aab --output=gen/app.apks", ["/repo/gen/app.apks"]],
    ["bundletool build-bundle --modules=gen/base.zip --output=gen/app.aab", ["/repo/gen/app.aab"]],
    ["bundletool get-size total --apks=app.apks", []],
    ["uv run jadx -d gen/out app.apk", ["/repo/gen/out"]],
    ["timeout 60 foremost -i disk.img -o gen/carved", ["/repo/gen/carved"]],
    ["sudo binwalk -e firmware.bin", ["/repo/_firmware.bin.extracted"]],
    ["xvfb-run -a -e gen/xvfb.err jadx -d gen/out app.apk", ["/repo/gen/xvfb.err", "/repo/gen/out"]],
    ["pnpm run decompile", []],
    ["constructor -d gen/out app.apk", []],
    ["jadx --constructor -d gen/out app.apk", ["/repo/gen/out"]],
    ["./tools/jadx -d gen/out app.apk", ["/repo/gen/out"]],
    ["cd gen && jadx -d out ../app.apk", ["/repo/gen/out"]],
    ["echo x > gen/f.txt", ["/repo/gen/f.txt"]],
    ["echo x | tee gen/f.txt", ["/repo/gen/f.txt"]],
    ["sed -i s/a/b/ gen/f.txt", ["/repo/s/a/b", "/repo/gen/f.txt"]],
    ["perl -i -pe s/a/b/ gen/f.txt", ["/repo/s/a/b", "/repo/gen/f.txt"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
