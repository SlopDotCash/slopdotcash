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

describe("shellWrites compiler or build tools", () => {
  it("counts the file a compiler or build tool writes", () => {
    expect(shellWrites("gcc -O2 -o gen/app main.c", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("clang++ -o gen/app main.cpp", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("rustc -o gen/app main.rs", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("rustc --emit=link=gen/app main.rs", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("zig cc -o gen/app main.c", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("zig build-exe main.zig -femit-bin=gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cargo build --target-dir gen/target", "/repo")).toEqual(["/repo/gen/target"]);
    expect(shellWrites("go build -o gen/app .", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("javac -d gen/classes Main.java", "/repo")).toEqual(["/repo/gen/classes"]);
    expect(shellWrites("kotlinc -include-runtime -d gen/app.jar Main.kt", "/repo")).toEqual(["/repo/gen/app.jar"]);
    expect(shellWrites("erlc -o gen/ebin module.erl", "/repo")).toEqual(["/repo/gen/ebin"]);
    expect(shellWrites("elixirc -o gen/ebin lib.ex", "/repo")).toEqual(["/repo/gen/ebin"]);
    expect(shellWrites("msbuild app.csproj /p:OutputPath=gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("dotnet build --output gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("dotnet publish -o gen/publish", "/repo")).toEqual(["/repo/gen/publish"]);
    expect(shellWrites("csc -out:gen/app.exe Program.cs", "/repo")).toEqual(["/repo/gen/app.exe"]);
    expect(shellWrites("swift build --build-path gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("nim compile -o:gen/app main.nim", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cmake -S . -B gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("cmake --build gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("meson setup gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("meson compile -C gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("gn gen gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("tsc --outDir gen/dist src/index.ts", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("esbuild src/index.ts --outfile=gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup src/index.js --file gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("webpack --output-path gen/dist", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("vite build --outDir gen/dist", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("parcel build --dist-dir gen/dist index.html", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("babel src --out-dir gen/dist", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("terser src/index.js -o gen/index.min.js", "/repo")).toEqual(["/repo/gen/index.min.js"]);
    expect(shellWrites("wasm-pack build --out-dir gen/pkg", "/repo")).toEqual(["/repo/gen/pkg"]);
    expect(shellWrites("emcc -o gen/app.html main.c", "/repo")).toEqual(["/repo/gen/app.html"]);
    expect(shellWrites("elm make src/Main.elm --output=gen/main.js", "/repo")).toEqual(["/repo/gen/main.js"]);
    expect(shellWrites("pyinstaller --distpath gen/dist --workpath gen/build app.py", "/repo")).toEqual(["/repo/gen/dist", "/repo/gen/build"]);
    expect(shellWrites("python3 -m zipapp src -o gen/app.pyz", "/repo")).toEqual(["/repo/gen/app.pyz"]);
    expect(shellWrites("sudo gcc -o gen/app main.c", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && gcc -o app ../main.c", "/repo")).toEqual(["/repo/gen/app"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("gcc -c main.c", "/repo")).toEqual([]);
    expect(shellWrites("cargo build", "/repo")).toEqual([]);
    expect(shellWrites("go build ./...", "/repo")).toEqual([]);
    expect(shellWrites("make -j4", "/repo")).toEqual([]);
    expect(shellWrites("ninja -C build", "/repo")).toEqual([]);
    expect(shellWrites("tsc -p tsconfig.json", "/repo")).toEqual([]);
    expect(shellWrites("vite build", "/repo")).toEqual([]);
    expect(shellWrites("esbuild src/index.ts", "/repo")).toEqual([]);
  });
});
