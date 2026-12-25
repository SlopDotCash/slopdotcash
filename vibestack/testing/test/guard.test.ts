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

describe("shellWrites diagram", () => {
  it("counts the file a diagram, architecture-model or schema-diagram tool writes, and only that file", () => {
    expect(shellWrites("dot -Tpng in.dot -o gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("neato -Tsvg in.dot -o gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("fdp -Tpdf in.dot -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("circo -Tpng in.dot -o gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("plantuml -o gen diagram.puml", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("d2 diagram.d2 gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("structurizr export -workspace workspace.dsl -format plantuml -output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("schemaspy -t pgsql -db app -o gen/schema", "/repo")).toEqual(["/repo/gen/schema"]);
    expect(shellWrites("asy -o gen/out.pdf figure.asy", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("blockdiag -o gen/out.png diagram.diag", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("seqdiag -o gen/out.png diagram.diag", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("drawio -x -o gen/out.pdf diagram.drawio", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("svgbob diagram.txt -o gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("ditaa diagram.txt gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("nomnoml diagram.noml gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("cd gen && dot -Tpng ../in.dot -o out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("dot -Tpng in.dot", "/repo")).toEqual([]);
    expect(shellWrites("plantuml -checkonly diagram.puml", "/repo")).toEqual([]);
    expect(shellWrites("dot -o -", "/repo")).toEqual([]);
    expect(shellWrites("dot -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("dot -o https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("dot -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("dot --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
