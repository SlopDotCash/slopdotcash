import { describe, expect, it } from "vitest";
import os from "node:os";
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

describe("shellWrites compilers, bundlers and build tools", () => {
  it("counts the output a vite, webpack, parcel, tsup, esbuild, rollup, babel, swc, tsc, gcc, clang, rustc, go, javac, cargo, gradle, maven, cmake, meson, ninja, bazel, swift, dotnet, sass, deno, bun or zig build writes", () => {
    const cases: [string, string[]][] = [
    ["vite build", ["/repo/dist"]],
    ["vite build --outDir gen", ["/repo/gen"]],
    ["vite build --outDir=gen", ["/repo/gen"]],
    ["vite --config vite.config.ts build", ["/repo/dist"]],
    ["pnpm exec vite build", ["/repo/dist"]],
    ["npx vite build --mode production", ["/repo/dist"]],
    ["cd app && vite build", ["/repo/app/dist"]],
    ["webpack", ["/repo/dist"]],
    ["webpack --output-path gen", ["/repo/gen"]],
    ["webpack --output-path gen --output-filename app.js", ["/repo/gen/app.js"]],
    ["webpack --mode production --config webpack.config.cjs", ["/repo/dist"]],
    ["parcel build src/index.html", ["/repo/dist"]],
    ["parcel build --dist-dir gen src/index.html", ["/repo/gen"]],
    ["parcel watch src/index.html", ["/repo/dist"]],
    ["tsup src/index.ts", ["/repo/dist"]],
    ["tsup src/index.ts --out-dir gen", ["/repo/gen"]],
    ["tsup src/index.ts -d gen", ["/repo/gen"]],
    ["esbuild src/index.ts --outfile=gen/app.js", ["/repo/gen/app.js"]],
    ["esbuild src/index.ts --outdir=gen", ["/repo/gen"]],
    ["esbuild src/index.ts --bundle --metafile=gen/meta.json --outfile=gen/app.js", ["/repo/gen/app.js", "/repo/gen/meta.json"]],
    ["rollup src/index.ts -o gen/app.js", ["/repo/gen/app.js"]],
    ["rollup -c rollup.config.mjs -d gen", ["/repo/gen"]],
    ["rollup src/index.ts --file gen/app.js --format es", ["/repo/gen/app.js"]],
    ["babel src -d gen", ["/repo/gen"]],
    ["babel src/index.ts -o gen/app.js", ["/repo/gen/app.js"]],
    ["swc src -d gen", ["/repo/gen"]],
    ["swc src/index.ts -o gen/app.js", ["/repo/gen/app.js"]],
    ["tailwindcss -i src/app.css -o gen/app.css", ["/repo/gen/app.css"]],
    ["tailwindcss --input src/app.css --output gen/app.css", ["/repo/gen/app.css"]],
    ["postcss src/app.css -o gen/app.css", ["/repo/gen/app.css"]],
    ["postcss src/app.css --dir gen", ["/repo/gen"]],
    ["postcss --replace src/app.css src/print.css", ["/repo/src/app.css", "/repo/src/print.css"]],
    ["lightningcss --bundle src/app.css -o gen/app.css", ["/repo/gen/app.css"]],
    ["ng build --output-path gen", ["/repo/gen"]],
    ["ng build --configuration production --output-path=gen", ["/repo/gen"]],
    ["bun build src/index.ts --outdir gen", ["/repo/gen"]],
    ["bun build src/index.ts --outfile gen/app.js", ["/repo/gen/app.js"]],
    ["bun build --compile src/cli.ts", ["/repo/cli"]],
    ["bun build --compile --outfile gen/cli src/cli.ts", ["/repo/gen/cli"]],
    ["deno compile main.ts", ["/repo/main"]],
    ["deno compile -o gen/app main.ts", ["/repo/gen/app"]],
    ["deno compile --output gen/app --allow-read main.ts", ["/repo/gen/app"]],
    ["deno bundle main.ts gen/app.js", ["/repo/gen/app.js"]],
    ["tsc src/index.ts", ["/repo/src/index.js"]],
    ["tsc src/index.ts src/util.ts", ["/repo/src/index.js", "/repo/src/util.js"]],
    ["tsc --outDir gen src/index.ts", ["/repo/gen"]],
    ["tsc --outFile gen/app.js src/index.ts", ["/repo/gen/app.js"]],
    ["tsc --declaration src/index.ts", ["/repo/src/index.d.ts", "/repo/src/index.js"]],
    ["tsc --declarationDir gen/types --outDir gen src/index.ts", ["/repo/gen", "/repo/gen/types"]],
    ["tsc -w src/index.ts", ["/repo/src/index.js"]],
    ["sass src/app.scss gen/app.css", ["/repo/gen/app.css"]],
    ["sass --update src:gen", ["/repo/gen"]],
    ["sass --watch src/app.scss:gen/app.css", ["/repo/gen/app.css"]],
    ["lessc src/app.less gen/app.css", ["/repo/gen/app.css"]],
    ["gcc main.c", ["/repo/a.out"]],
    ["gcc -O2 -Wall main.c util.c", ["/repo/a.out"]],
    ["gcc main.c -o gen/app", ["/repo/gen/app"]],
    ["gcc -c src/main.c", ["/repo/main.o"]],
    ["gcc -c src/main.c src/util.c", ["/repo/main.o", "/repo/util.o"]],
    ["clang -c main.c -o gen/main.o", ["/repo/gen/main.o"]],
    ["g++ main.cpp -o gen/app", ["/repo/gen/app"]],
    ["gcc -S main.c", ["/repo/main.s"]],
    ["gcc -MF gen/main.d -c main.c", ["/repo/gen/main.d", "/repo/main.o"]],
    ["gcc -I include -L lib -l m main.c", ["/repo/a.out"]],
    ["gcc --sysroot=/opt/sys main.c", ["/repo/a.out"]],
    ["clang++ -std=c++17 main.cpp", ["/repo/a.out"]],
    ["rustc main.rs", ["/repo/main"]],
    ["rustc src/main.rs -o gen/app", ["/repo/gen/app"]],
    ["rustc --crate-type lib src/lib.rs", ["/repo/liblib.rlib"]],
    ["rustc --crate-name app --out-dir gen src/main.rs", ["/repo/gen/app"]],
    ["rustc --edition 2021 main.rs", ["/repo/main"]],
    ["go build ./cmd/app", ["/repo/app"]],
    ["go build", ["/repo/repo"]],
    ["go build main.go", ["/repo/main"]],
    ["go build -o gen/app ./cmd/app", ["/repo/gen/app"]],
    ["go build -tags netgo ./cmd/app", ["/repo/app"]],
    ["go install ./cmd/app", [`${os.homedir()}/go/bin/app`]],
    ["go test -c ./pkg/util", ["/repo/util.test"]],
    ["go build -C app ./cmd/tool", ["/repo/app/tool"]],
    ["javac src/Main.java", ["/repo/src/Main.class"]],
    ["javac -d gen src/Main.java", ["/repo/gen"]],
    ["javac -cp lib/a.jar -d gen -s gen/generated src/Main.java", ["/repo/gen", "/repo/gen/generated"]],
    ["javac --release 21 -d gen src/Main.java", ["/repo/gen"]],
    ["kotlinc src/Main.kt -d gen/app.jar", ["/repo/gen/app.jar"]],
    ["scalac -d gen src/Main.scala", ["/repo/gen"]],
    ["swiftc src/main.swift -o gen/app", ["/repo/gen/app"]],
    ["swiftc -module-name App -o gen/app src/main.swift", ["/repo/gen/app"]],
    ["zig build", ["/repo/zig-out"]],
    ["zig build -p gen", ["/repo/gen"]],
    ["zig build --prefix gen", ["/repo/gen"]],
    ["zig build-exe src/main.zig", ["/repo/main"]],
    ["zig build-exe -femit-bin=gen/app src/main.zig", ["/repo/gen/app"]],
    ["zig cc main.c -o gen/app", ["/repo/gen/app"]],
    ["cargo build", ["/repo/target"]],
    ["cargo build --release -p app", ["/repo/target"]],
    ["cargo test", ["/repo/target"]],
    ["cargo check", ["/repo/target"]],
    ["cargo build --target-dir gen", ["/repo/gen"]],
    ["cargo build --manifest-path app/Cargo.toml", ["/repo/app/target"]],
    ["cargo +nightly build", ["/repo/target"]],
    ["cargo install --path .", [`${os.homedir()}/.cargo/bin`]],
    ["cargo install --root gen --path .", ["/repo/gen/bin"]],
    ["swift build", ["/repo/.build"]],
    ["swift build -c release", ["/repo/.build"]],
    ["swift build --package-path app", ["/repo/app/.build"]],
    ["swift build --build-path gen", ["/repo/gen"]],
    ["dotnet build", ["/repo/bin"]],
    ["dotnet build -c Release", ["/repo/bin"]],
    ["dotnet publish -o gen", ["/repo/gen"]],
    ["dotnet pack --output gen", ["/repo/gen"]],
    ["gradle build", ["/repo/build"]],
    ["./gradlew build", ["/repo/build"]],
    ["gradle test", ["/repo/build"]],
    ["gradle :app:build", ["/repo/build"]],
    ["gradle -p app build", ["/repo/app/build"]],
    ["gradle build -x test", ["/repo/build"]],
    ["gradle --offline build", ["/repo/build"]],
    ["mvn package", ["/repo/target"]],
    ["./mvnw verify", ["/repo/target"]],
    ["mvn -DskipTests package", ["/repo/target"]],
    ["mvn clean package", ["/repo/target"]],
    ["mvn -f app/pom.xml package", ["/repo/app/target"]],
    ["mvn compiler:compile", ["/repo/target"]],
    ["mvn -o package", ["/repo/target"]],
    ["mvn package -l gen/build.log", ["/repo/gen/build.log", "/repo/target"]],
    ["cmake -S . -B gen", ["/repo/gen"]],
    ["cmake -B gen", ["/repo/gen"]],
    ["cmake .", ["/repo"]],
    ["cmake --build gen", ["/repo/gen"]],
    ["cmake --build gen --target app", ["/repo/gen"]],
    ["cmake --install gen --prefix /opt/app", ["/opt/app"]],
    ["cmake -G Ninja -B gen", ["/repo/gen"]],
    ["meson setup gen", ["/repo/gen"]],
    ["meson setup gen src", ["/repo/gen"]],
    ["meson compile -C gen", ["/repo/gen"]],
    ["meson test -C gen", ["/repo/gen"]],
    ["meson install -C gen --destdir stage", ["/repo/stage"]],
    ["ninja", ["/repo"]],
    ["ninja -C gen", ["/repo/gen"]],
    ["ninja -j4 -C gen app", ["/repo/gen"]],
    ["ninja -f build.ninja", ["/repo"]],
    ["bazel build //app:bin", ["/repo/bazel-out"]],
    ["bazel test //...", ["/repo/bazel-out"]],
    ["bazel --output_base=/tmp/bazel build //app:bin", ["/tmp/bazel"]],
    ["buck2 build //app:bin", ["/repo/buck-out"]],
    ["sbt compile", ["/repo/target"]],
    ["sbt test", ["/repo/target"]],
    ["mix compile", ["/repo/_build"]],
    ["mix test", ["/repo/_build"]],
    ["rebar3 compile", ["/repo/_build"]],
    ["stack build", ["/repo/.stack-work"]],
    ["cabal build", ["/repo/dist-newstyle"]],
    ["cabal build --builddir=gen", ["/repo/gen"]],
    ["qmake", ["/repo"]],
    ["qmake -o gen/Makefile app.pro", ["/repo/gen/Makefile"]],
    ["./configure", ["/repo"]],
    ["./configure --prefix=/opt/app", ["/repo"]],
    ["python3 -m build", ["/repo/dist"]],
    ["python3 -m build --outdir gen", ["/repo/gen"]],
    ["python -m build -o gen", ["/repo/gen"]],
    ["xcodebuild -scheme App -derivedDataPath gen build", ["/repo/gen"]],
    ["xcodebuild -project App.xcodeproj -archivePath gen/App.xcarchive archive", ["/repo/gen/App.xcarchive"]],
    ["sudo cargo build", ["/repo/target"]],
    ["cd app && cargo build", ["/repo/app/target"]],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["vite dev", []],
    ["vite preview", []],
    ["vite --help", []],
    ["webpack --version", []],
    ["parcel serve src/index.html", []],
    ["esbuild src/index.ts", []],
    ["esbuild src/index.ts --bundle", []],
    ["rollup src/index.ts", []],
    ["babel src/index.ts", []],
    ["swc src/index.ts", []],
    ["tailwindcss -i src/app.css", []],
    ["postcss src/app.css", []],
    ["ng serve", []],
    ["ng build", []],
    ["bun build src/index.ts", []],
    ["bun run build", []],
    ["deno check main.ts", []],
    ["deno bundle main.ts", []],
    ["deno fmt", []],
    ["tsc --noEmit src/index.ts", []],
    ["tsc -p tsconfig.json", []],
    ["tsc --help", []],
    ["sass src/app.scss", []],
    ["lessc src/app.less", []],
    ["gcc -E main.c", []],
    ["gcc -fsyntax-only main.c", []],
    ["gcc --version", []],
    ["gcc -v", []],
    ["rustc --version", []],
    ["rustc --print cfg", []],
    ["go vet ./...", []],
    ["go run main.go", []],
    ["go build ./...", []],
    ["go test ./...", []],
    ["javac -version", []],
    ["kotlinc -help", []],
    ["swiftc --version", []],
    ["zig test src/main.zig", []],
    ["zig fmt src/main.zig", []],
    ["cargo clean", []],
    ["cargo doc", []],
    ["cargo new app", []],
    ["cargo --version", []],
    ["swift package init", []],
    ["swift --version", []],
    ["dotnet --info", []],
    ["dotnet run", []],
    ["gradle clean", []],
    ["gradle tasks", []],
    ["gradle --version", []],
    ["gradle build --dry-run", []],
    ["mvn clean", []],
    ["mvn --version", []],
    ["mvn help:effective-pom", []],
    ["cmake --help", []],
    ["meson configure gen", []],
    ["meson introspect gen", []],
    ["ninja -t targets", []],
    ["ninja -n", []],
    ["bazel query //...", []],
    ["bazel clean", []],
    ["sbt clean", []],
    ["mix format", []],
    ["mix clean", []],
    ["stack clean", []],
    ["cabal clean", []],
    ["qmake -v", []],
    ["./configure --help", []],
    ["python3 -m build --help", []],
    ["xcodebuild -list", []],
    ["pnpm run build", []],
    ["yarn build", []],
    ["npm run build", []],
    ["make", []],
    ["make -C app", []],
    ["ant build", []],
    ["vite build --outDir $DEST", []],
    ["cargo build --target-dir $DEST", []],
    ["gcc main.c -o $DEST", []],
    ["esbuild src/index.ts --outfile=-", []],
    ["webpack --output-path $DEST", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
