import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decide, shellDeletes, shellWrites } from "../../guard.ts";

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
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-interpreter-"));
    for (const dir of [".git", "gen", "spec", "src", "test/traces"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
    for (const file of ["gen/package.json", "spec/lock.json", "test/x.test.ts"]) fs.writeFileSync(path.join(root, file), "x");
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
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

describe("interpreter code-string payloads", () => {
  const writes = (command: string) => shellWrites(command, "/repo");
  const deletes = (command: string) => shellDeletes(command, "/repo");

  it("counts the files a python -c payload writes and deletes", () => {
    expect(writes(`python3 -c "open('gen/f','w').write('x')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`python3.12 -Ic "from pathlib import Path; Path('gen/f').write_text('x')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`python3 -c "p='gen/f'; open(p,'w')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`python3 -c "import os; open(os.path.join('gen','f'),'w')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`python3 -c "for f in ['gen/a','gen/b']: open(f,'w')"`)).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(writes(`python3 -c "import shutil; shutil.copy('src/a','gen/f')"`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`python3 -c "import os; os.remove('test/x.test.ts')"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(deletes(`python3 -c "import shutil; shutil.rmtree('test/traces')"`)).toEqual(["/repo/test/traces"]);
    expect(writes("python3 <<'PY'\nopen('gen/f','w')\nPY")).toEqual(["/repo/gen/f"]);
    expect(writes(`python3 <<< "open('gen/f','w')"`)).toEqual(["/repo/gen/f"]);
  });

  it("counts the files a node, bun or deno payload writes and deletes", () => {
    expect(writes(`node -e "require('fs').writeFileSync('gen/f','x')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`node --eval="const fs=require('fs'); const p='gen/f'; fs.createWriteStream(p)"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`node -e "const fs=require('fs'); ['gen/a','gen/b'].forEach(f=>fs.writeFileSync(f,'x'))"`)).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(deletes(`node -e "require('fs').unlinkSync('test/x.test.ts')"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`bun -e "await Bun.write('gen/f','x')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`deno eval "await Deno.writeTextFile('gen/f','x')"`)).toEqual(["/repo/gen/f"]);
    expect(writes("node <<'JS'\nrequire('fs').writeFileSync('gen/f','x')\nJS")).toEqual(["/repo/gen/f"]);
  });

  it("counts the files ruby, perl, php and lua payloads write and delete", () => {
    expect(writes(`ruby -e "File.write('gen/f','x')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`ruby -we "['gen/a','gen/b'].each { |f| File.write(f,'x') }"`)).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(deletes(`ruby -e "File.delete('test/x.test.ts')"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`perl -e "open(my $fh, '>', 'gen/f')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`perl -e "open(FH, '>gen/f')"`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`perl -e "for my $f (qw(test/a.test.ts test/b.test.ts)) { unlink $f }"`)).toEqual(["/repo/test/a.test.ts", "/repo/test/b.test.ts"]);
    expect(writes(`php -r "file_put_contents('gen/f','x');"`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`php -r "unlink('test/x.test.ts');"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`lua -e "io.open('gen/f','w'):write('x')"`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`lua -e "os.remove('test/x.test.ts')"`)).toEqual(["/repo/test/x.test.ts"]);
  });

  it("counts the files R, julia, awk, groovy, tcl and powershell payloads write and delete", () => {
    expect(writes(`Rscript -e "writeLines('x','gen/f')"`)).toEqual(["/repo/gen/f"]);
    expect(writes(`Rscript -e "write.csv(data.frame(x=1), file='gen/f.csv')"`)).toEqual(["/repo/gen/f.csv"]);
    expect(deletes(`Rscript -e "file.remove('test/x.test.ts')"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`julia -e 'write("gen/f","x")'`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`julia -e 'rm("test/x.test.ts")'`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`awk 'BEGIN{print "x" > "gen/f"}'`)).toEqual(["/repo/gen/f"]);
    expect(writes(`groovy -e "new File('gen/f').write('x')"`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`expect -c "file delete test/x.test.ts"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`pwsh -Command "Set-Content -Path gen/f -Value x"`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`pwsh -Command "Remove-Item test/x.test.ts"`)).toEqual(["/repo/test/x.test.ts"]);
    // PowerShell takes every word after -Command as the command, and its flag names are
    // case-insensitive: the unquoted and lowercase forms name the same delete.
    expect(deletes(`pwsh -Command Remove-Item test/x.test.ts`)).toEqual(["/repo/test/x.test.ts"]);
    expect(deletes(`pwsh -c Remove-Item test/x.test.ts`)).toEqual(["/repo/test/x.test.ts"]);
    expect(deletes(`pwsh -command "Remove-Item test/x.test.ts"`)).toEqual(["/repo/test/x.test.ts"]);
    expect(writes(`pwsh -command Set-Content -Path gen/f -Value x`)).toEqual(["/repo/gen/f"]);
    expect(deletes(`pwsh -EncodedCommand UgBlAG0AbwB2AGUALQBJAHQAZQBtACAAdABlAHMAdAAvAHgALgB0AGUAcwB0AC4AdABzAA==`)).toEqual(["/repo/test/x.test.ts"]);
    expect(deletes(`pwsh -encodedcommand UgBlAG0AbwB2AGUALQBJAHQAZQBtACAAdABlAHMAdAAvAHgALgB0AGUAcwB0AC4AdABzAA==`)).toEqual(["/repo/test/x.test.ts"]);
  });

  it("judges a payload by the same owned, evidence and test rules as a redirect or rm", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-interpreter-"));
    for (const dir of [".git", "gen", "spec", "src", "test/traces"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
    for (const file of ["gen/package.json", "spec/lock.json", "test/x.test.ts"]) fs.writeFileSync(path.join(root, file), "x");
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
    expect(kind(`python3 -c "open('spec/lock.json','w')"`)).toBe("deny");
    expect(kind(`node -e "require('fs').writeFileSync('test/traces/a.json','x')"`)).toBe("ask");
    expect(kind(`python3 -c "import os; os.remove('test/x.test.ts')"`)).toBe("ask");
    expect(kind(`ruby -e "File.write('src/ok.txt','x')"`)).toBe("allow");
  });

  it("does not count reads, mentions, script files or paths the payload does not name", () => {
    expect(writes(`python3 -c "print(open('gen/f').read())"`)).toEqual([]);
    expect(writes(`python3 -c "open('gen/f','r')"`)).toEqual([]);
    expect(writes(`python3 -c "# open('gen/f','w')"`)).toEqual([]);
    expect(writes(`python3 script.py "open('gen/f','w')"`)).toEqual([]);
    expect(writes(`python3 -c "import sys; open(sys.argv[1],'w')" gen/f`)).toEqual([]);
    expect(writes(`python3 -c "p=input(); open(p,'w')"`)).toEqual([]);
    expect(writes(`node -e "console.log(require('fs').readFileSync('gen/f','utf8'))"`)).toEqual([]);
    expect(writes(`node script.js -e "require('fs').writeFileSync('gen/f','x')"`)).toEqual([]);
    expect(writes(`perl -e "open(my $fh, '<', 'gen/f')"`)).toEqual([]);
    expect(writes(`awk '{print $1}' gen/f`)).toEqual([]);
    expect(writes("python3 script.py <<'EOF'\nopen('gen/f','w')\nEOF")).toEqual([]);
    expect(deletes(`python3 -c "x=[1,2]; x.remove(1)"`)).toEqual([]);
  });
});
