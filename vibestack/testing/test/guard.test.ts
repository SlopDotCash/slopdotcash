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

describe("shellWrites diagram, architecture-model and schema-diagram tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a diagram, architecture-model or schema-diagram tool writes, and nothing for query, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("drawio -x -f png -o gen/diagram.png diagram.drawio", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("drawio --export --format svg --output=gen/diagram.svg diagram.drawio", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("draw.io -x -f pdf -e -b 10 -o gen/diagram.pdf diagram.drawio", "/repo")).toEqual(["/repo/gen/diagram.pdf"]);
    expect(shellWrites("sudo drawio -x -f png -o gen/diagram.png diagram.drawio", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("drawio diagram.drawio", "/repo")).toEqual([]);
    expect(shellWrites("drawio -x -f png diagram.drawio", "/repo")).toEqual([]);
    expect(shellWrites("drawio -o gen/diagram.png diagram.drawio", "/repo")).toEqual([]);
    expect(shellWrites("drawio -x -f png -o $OUTPUT diagram.drawio", "/repo")).toEqual([]);
    expect(shellWrites("kroki convert diagram.puml --type plantuml --format svg --out-file gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("kroki convert gen/diagram.dot -o gen/diagram.png", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("kroki convert gen/diagram.puml", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("kroki-cli convert diagram.mmd", "/repo")).toEqual(["/repo/diagram.svg"]);
    expect(shellWrites("kroki convert - -t dot -o gen/diagram.png", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("kroki convert - -t dot", "/repo")).toEqual([]);
    expect(shellWrites("kroki convert diagram.puml --out-file -", "/repo")).toEqual([]);
    expect(shellWrites("kroki convert diagram.puml --format png", "/repo")).toEqual([]);
    expect(shellWrites("kroki encode diagram.puml", "/repo")).toEqual([]);
    expect(shellWrites("kroki convert diagram.puml -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("structurizr-cli export -workspace workspace.dsl -format plantuml -output gen/diagrams", "/repo")).toEqual(["/repo/gen/diagrams"]);
    expect(shellWrites("structurizr export -workspace workspace.dsl -format mermaid --output gen/diagrams", "/repo")).toEqual(["/repo/gen/diagrams"]);
    expect(shellWrites("structurizr-cli export -workspace workspace.dsl -format static -output=gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("structurizr-cli validate -workspace workspace.dsl", "/repo")).toEqual([]);
    expect(shellWrites("structurizr-cli push -id 12345 -workspace workspace.dsl", "/repo")).toEqual([]);
    expect(shellWrites("structurizr-cli export -workspace workspace.dsl -format plantuml", "/repo")).toEqual([]);
    expect(shellWrites("likec4 build -o gen/dist", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("likec4 build --output=gen/dist --title Architecture", "/repo")).toEqual(["/repo/gen/dist"]);
    expect(shellWrites("likec4 export png -o gen/assets", "/repo")).toEqual(["/repo/gen/assets"]);
    expect(shellWrites("likec4 export jpg --outdir gen/assets --filter index", "/repo")).toEqual(["/repo/gen/assets"]);
    expect(shellWrites("likec4 export json -o gen/dump.json", "/repo")).toEqual(["/repo/gen/dump.json"]);
    expect(shellWrites("likec4 export json", "/repo")).toEqual(["/repo/likec4.json"]);
    expect(shellWrites("likec4 export drawio -o gen/diagrams", "/repo")).toEqual(["/repo/gen/diagrams"]);
    expect(shellWrites("likec4 gen react --outfile gen/likec4.generated.tsx", "/repo")).toEqual(["/repo/gen/likec4.generated.tsx"]);
    expect(shellWrites("likec4 codegen model -o gen/model.ts", "/repo")).toEqual(["/repo/gen/model.ts"]);
    expect(shellWrites("likec4 gen mermaid --outdir gen/diagrams", "/repo")).toEqual(["/repo/gen/diagrams"]);
    expect(shellWrites("likec4 serve", "/repo")).toEqual([]);
    expect(shellWrites("likec4 validate", "/repo")).toEqual([]);
    expect(shellWrites("likec4 export png", "/repo")).toEqual([]);
    expect(shellWrites("likec4 build -o $DIST", "/repo")).toEqual([]);
    expect(shellWrites("svgbob -o gen/diagram.svg diagram.txt", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("svgbob --output=gen/diagram.svg --font-size 14 diagram.txt", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("svgbob_cli diagram.txt -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("svgbob diagram.txt", "/repo")).toEqual([]);
    expect(shellWrites("svgbob -o $OUTPUT diagram.txt", "/repo")).toEqual([]);
    expect(shellWrites("dbml2sql schema.dbml -o gen/schema.sql", "/repo")).toEqual(["/repo/gen/schema.sql"]);
    expect(shellWrites("dbml2sql schema.dbml --postgres --out-file=gen/schema.sql", "/repo")).toEqual(["/repo/gen/schema.sql"]);
    expect(shellWrites("sql2dbml dump.sql --postgres -o gen/schema.dbml", "/repo")).toEqual(["/repo/gen/schema.dbml"]);
    expect(shellWrites("db2dbml postgres postgresql://localhost/dbname -o gen/schema.dbml", "/repo")).toEqual(["/repo/gen/schema.dbml"]);
    expect(shellWrites("dbml2sql schema.dbml", "/repo")).toEqual([]);
    expect(shellWrites("sql2dbml dump.sql --mysql", "/repo")).toEqual([]);
    expect(shellWrites("dbml2sql schema.dbml -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("tbls out -t json -o gen/schema.json", "/repo")).toEqual(["/repo/gen/schema.json"]);
    expect(shellWrites("tbls out -t plantuml --output=gen/schema.puml", "/repo")).toEqual(["/repo/gen/schema.puml"]);
    expect(shellWrites("tbls out -t svg --table users -o gen/users.svg", "/repo")).toEqual(["/repo/gen/users.svg"]);
    expect(shellWrites("tbls out -t json", "/repo")).toEqual([]);
    expect(shellWrites("tbls diff", "/repo")).toEqual([]);
    expect(shellWrites("tbls out -t json -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("schemacrawler --server=postgresql --database=mydb --info-level=standard --command=schema --output-format=html --output-file=gen/schema.html", "/repo")).toEqual(["/repo/gen/schema.html"]);
    expect(shellWrites("schemacrawler --server sqlite --database sc.db --command schema --output-format png --output-file gen/er.png", "/repo")).toEqual(["/repo/gen/er.png"]);
    expect(shellWrites("schemacrawler --server=postgresql --database=mydb --command=schema", "/repo")).toEqual([]);
    expect(shellWrites("schemacrawler --server=postgresql --database=mydb --command=schema --output-file=$OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("vl-convert vl2svg -i chart.vl.json -o gen/chart.svg", "/repo")).toEqual(["/repo/gen/chart.svg"]);
    expect(shellWrites("vl-convert vl2png --input chart.vl.json --output=gen/chart.png --scale 2", "/repo")).toEqual(["/repo/gen/chart.png"]);
    expect(shellWrites("vl-convert vg2svg -i chart.vg.json -o gen/chart.svg", "/repo")).toEqual(["/repo/gen/chart.svg"]);
    expect(shellWrites("vl-convert vl2vg -i chart.vl.json -o gen/chart.vg.json", "/repo")).toEqual(["/repo/gen/chart.vg.json"]);
    expect(shellWrites("vl-convert vl2svg -i chart.vl.json", "/repo")).toEqual([]);
    expect(shellWrites("vl-convert serve --host 127.0.0.1 --port 3000", "/repo")).toEqual([]);
    expect(shellWrites("vl-convert vl2png -i chart.vl.json -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("vg2png chart.vg.json gen/chart.png", "/repo")).toEqual(["/repo/gen/chart.png"]);
    expect(shellWrites("vg2svg -b data chart.vg.json gen/chart.svg", "/repo")).toEqual(["/repo/gen/chart.svg"]);
    expect(shellWrites("vg2png chart.vg.json", "/repo")).toEqual([]);
    expect(shellWrites("vg2svg chart.vg.json $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("wavedrom-cli -i wave.json -s gen/wave.svg", "/repo")).toEqual(["/repo/gen/wave.svg"]);
    expect(shellWrites("wavedrompy --input wave.json --svg=gen/wave.svg", "/repo")).toEqual(["/repo/gen/wave.svg"]);
    expect(shellWrites("wavedrom-cli -i wave.json", "/repo")).toEqual([]);
    expect(shellWrites("wavedrompy -i wave.json", "/repo")).toEqual([]);
    expect(shellWrites("wavedrom-cli -i wave.json -s $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("nomnoml diagram.noml gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("nomnoml -i diagram.noml -f svg -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("nomnoml --input diagram.noml --output=gen/diagram.png", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("nomnoml diagram.noml", "/repo")).toEqual([]);
    expect(shellWrites("nomnoml -i diagram.noml", "/repo")).toEqual([]);
    expect(shellWrites("nomnoml diagram.noml $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("bytefield-svg --source packet.edn --output gen/packet.svg", "/repo")).toEqual(["/repo/gen/packet.svg"]);
    expect(shellWrites("bytefield-svg -s packet.edn -o gen/packet.svg", "/repo")).toEqual(["/repo/gen/packet.svg"]);
    expect(shellWrites("bytefield-svg packet.edn", "/repo")).toEqual([]);
    expect(shellWrites("bytefield-svg -s packet.edn -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("dot2tex -f tikz -o gen/graph.tex graph.dot", "/repo")).toEqual(["/repo/gen/graph.tex"]);
    expect(shellWrites("dot2tex --format=pgf --output=gen/graph.tex graph.dot", "/repo")).toEqual(["/repo/gen/graph.tex"]);
    expect(shellWrites("dot2tex graph.dot", "/repo")).toEqual([]);
    expect(shellWrites("dot2tex -o $OUTPUT graph.dot", "/repo")).toEqual([]);
    expect(shellWrites("goplantuml -output gen/diagram.puml ./pkg", "/repo")).toEqual(["/repo/gen/diagram.puml"]);
    expect(shellWrites("goplantuml -output=gen/diagram.puml -recursive ./pkg", "/repo")).toEqual(["/repo/gen/diagram.puml"]);
    expect(shellWrites("goplantuml ./pkg", "/repo")).toEqual([]);
    expect(shellWrites("goplantuml -output $OUTPUT ./pkg", "/repo")).toEqual([]);
    expect(shellWrites("symbolator -i device.vhdl -o gen/device.svg", "/repo")).toEqual(["/repo/gen/device.svg"]);
    expect(shellWrites("symbolator --input device.v --format png --output=gen/device.png", "/repo")).toEqual(["/repo/gen/device.png"]);
    expect(shellWrites("symbolator -i device.vhdl -s gen/library.json -o gen/device.svg", "/repo")).toEqual(["/repo/gen/library.json","/repo/gen/device.svg"]);
    expect(shellWrites("symbolator -i device.vhdl", "/repo")).toEqual([]);
    expect(shellWrites("symbolator -i device.vhdl -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("dot -Tpng -o gen/graph.png graph.dot", "/repo")).toEqual([]);
    expect(shellWrites("neato -Tsvg -o gen/graph.svg graph.dot", "/repo")).toEqual([]);
    expect(shellWrites("plantuml -o gen/diagrams diagram.puml", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual([]);
    expect(shellWrites("d2 diagram.d2 gen/diagram.svg", "/repo")).toEqual([]);
    expect(shellWrites("ditaa diagram.txt gen/diagram.png", "/repo")).toEqual([]);
    expect(shellWrites("blockdiag -o gen/diagram.png diagram.diag", "/repo")).toEqual([]);
    expect(shellWrites("seqdiag -o gen/diagram.png diagram.diag", "/repo")).toEqual([]);
    expect(shellWrites("erd -i schema.sql -o gen/schema.png", "/repo")).toEqual([]);
    expect(shellWrites("gnuplot -e set-output diagram.gp", "/repo")).toEqual([]);
    expect(shellWrites("asy -o gen/diagram.pdf diagram.asy", "/repo")).toEqual([]);
    expect(shellWrites("mpost diagram.mp", "/repo")).toEqual([]);
    expect(shellWrites("dia -e gen/diagram.png diagram.dia", "/repo")).toEqual([]);
    expect(shellWrites("schemaspy -t pgsql -db mydb -o gen/schema-docs", "/repo")).toEqual([]);
    expect(shellWrites("pikchr --svg-only diagram.pikchr", "/repo")).toEqual([]);
    expect(shellWrites("wavedrom --input wave.json5", "/repo")).toEqual([]);
    expect(shellWrites("vl2png chart.vl.json", "/repo")).toEqual([]);
    expect(shellWrites("vl2svg chart.vl.json", "/repo")).toEqual([]);
    expect(shellWrites("vl2pdf chart.vl.json", "/repo")).toEqual([]);
    expect(shellWrites("excalidraw diagram.excalidraw", "/repo")).toEqual([]);
    expect(shellWrites("drawio -x -f png -o gen/diagram.png diagram.drawio > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/diagram.png"]);
    expect(shellWrites("kroki convert diagram.puml -o gen/diagram.svg | tee gen/log.txt", "/repo")).toEqual(["/repo/gen/diagram.svg","/repo/gen/log.txt"]);
    expect(shellWrites("likec4 export json -o gen/dump.json && echo done > gen/done.txt", "/repo")).toEqual(["/repo/gen/dump.json","/repo/gen/done.txt"]);
  });
});
