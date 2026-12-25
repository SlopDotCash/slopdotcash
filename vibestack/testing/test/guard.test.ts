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

describe("shellWrites diagram, architecture-model or schema-diagram tools", () => {
  it("counts the file a diagram, architecture-model or schema-diagram tool writes", () => {
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("plantuml -tpng -o gen/diagrams diagram.puml", "/repo")).toEqual(["/repo/gen/diagrams"]);
    expect(shellWrites("dot -Tpng graph.gv -o gen/graph.png", "/repo")).toEqual(["/repo/gen/graph.png"]);
    expect(shellWrites("dot -Tsvg -O gen/graph.gv", "/repo")).toEqual(["/repo/gen/graph.gv.svg"]);
    expect(shellWrites("neato -Tpdf graph.gv -o gen/graph.pdf", "/repo")).toEqual(["/repo/gen/graph.pdf"]);
    expect(shellWrites("d2 diagram.d2 gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("drawio -x -f png -o gen/diagram.png diagram.drawio", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("blockdiag -o gen/diagram.png diagram.diag", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("seqdiag -o gen/sequence.png sequence.diag", "/repo")).toEqual(["/repo/gen/sequence.png"]);
    expect(shellWrites("asy -o gen/figure.pdf figure.asy", "/repo")).toEqual(["/repo/gen/figure.pdf"]);
    expect(shellWrites("svgbob -o gen/diagram.svg diagram.bob", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("structurizr export -workspace workspace.dsl -format plantuml -output gen/diagrams", "/repo")).toEqual(["/repo/gen/diagrams"]);
    expect(shellWrites("dbml2sql schema.dbml -o gen/schema.sql", "/repo")).toEqual(["/repo/gen/schema.sql"]);
    expect(shellWrites("sudo mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("cd gen && d2 diagram.d2 diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("mmdc --help", "/repo")).toEqual([]);
    expect(shellWrites("dot -Tpng graph.gv", "/repo")).toEqual([]);
    expect(shellWrites("d2 diagram.d2", "/repo")).toEqual([]);
    expect(shellWrites("plantuml -version", "/repo")).toEqual([]);
    expect(shellWrites("drawio diagram.drawio", "/repo")).toEqual([]);
  });
});
