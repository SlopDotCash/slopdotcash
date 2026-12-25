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

describe("shellWrites site and documentation generators", () => {
  it("counts the directory a hugo, jekyll, mkdocs, sphinx, typedoc, mdbook, docusaurus, astro, vitepress, eleventy, zola, pelican, hexo, gatsby, next, nuxt, antora, asciidoctor, doxygen, rustdoc, cargo doc, javadoc, pdoc, honkit, quarto, lektor or nikola build writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["hugo", ["/repo/public"]],
    ["hugo -d gen", ["/repo/gen"]],
    ["hugo --destination gen", ["/repo/gen"]],
    ["hugo --destination=gen", ["/repo/gen"]],
    ["hugo -dgen", ["/repo/gen"]],
    ["hugo -s site", ["/repo/site/public"]],
    ["hugo --source site -d gen", ["/repo/gen"]],
    ["hugo --baseURL https://x.test/gen/ -D", ["/repo/public"]],
    ["hugo -e production --minify", ["/repo/public"]],
    ["cd site && hugo", ["/repo/site/public"]],
    ["hugo server", []],
    ["hugo server --renderToDisk", ["/repo/public"]],
    ["hugo server --renderToDisk -d gen", ["/repo/gen"]],
    ["hugo -s site server --renderToDisk", ["/repo/site/public"]],
    ["hugo version", []],
    ["hugo config", []],
    ["hugo --help", []],
    ["hugo new site gen", []],
    ["jekyll build", ["/repo/_site"]],
    ["jekyll b", ["/repo/_site"]],
    ["jekyll build -d gen", ["/repo/gen"]],
    ["jekyll build --destination gen", ["/repo/gen"]],
    ["jekyll build -s site -d gen", ["/repo/gen"]],
    ["jekyll build --config gen.yml", ["/repo/_site"]],
    ["jekyll serve", ["/repo/_site"]],
    ["jekyll s -d gen --port 4000", ["/repo/gen"]],
    ["jekyll clean", []],
    ["jekyll doctor", []],
    ["jekyll --version", []],
    ["bundle exec jekyll build -d gen", ["/repo/gen"]],
    ["mkdocs build", ["/repo/site"]],
    ["mkdocs build -d gen", ["/repo/gen"]],
    ["mkdocs build --site-dir gen", ["/repo/gen"]],
    ["mkdocs build --site-dir=gen --strict", ["/repo/gen"]],
    ["mkdocs build -f docs/mkdocs.yml", ["/repo/docs/site"]],
    ["mkdocs build -f docs/mkdocs.yml -d gen", ["/repo/docs/gen"]],
    ["mkdocs gh-deploy", ["/repo/site"]],
    ["mkdocs serve", []],
    ["mkdocs new gen", []],
    ["mkdocs --version", []],
    ["uv run mkdocs build -d gen", ["/repo/gen"]],
    ["python3 -m mkdocs build", ["/repo/site"]],
    ["sphinx-build docs gen", ["/repo/gen"]],
    ["sphinx-build -b html docs gen", ["/repo/gen"]],
    ["sphinx-build -b dirhtml -d gen/.doctrees docs gen", ["/repo/gen","/repo/gen/.doctrees"]],
    ["sphinx-build -w gen/warnings.txt docs out", ["/repo/out","/repo/gen/warnings.txt"]],
    ["sphinx-build -D html_theme=gen -a -E docs out", ["/repo/out"]],
    ["sphinx-build -c conf docs out", ["/repo/out"]],
    ["sphinx-build docs", []],
    ["sphinx-build --help", []],
    ["python -m sphinx -b html docs gen", ["/repo/gen"]],
    ["typedoc src/index.ts", ["/repo/docs"]],
    ["typedoc --out gen src/index.ts", ["/repo/gen"]],
    ["typedoc --out=gen --name gen-name src/index.ts", ["/repo/gen"]],
    ["typedoc --html gen src/index.ts", ["/repo/gen"]],
    ["typedoc --json gen/api.json src/index.ts", ["/repo/gen/api.json"]],
    ["typedoc --out gen --json gen/api.json src/index.ts", ["/repo/gen","/repo/gen/api.json"]],
    ["typedoc --emit none src/index.ts", []],
    ["typedoc --watch --out gen src/index.ts", ["/repo/gen"]],
    ["typedoc --version", []],
    ["pnpm exec typedoc --out gen src/index.ts", ["/repo/gen"]],
    ["mdbook build", ["/repo/book"]],
    ["mdbook build guide", ["/repo/guide/book"]],
    ["mdbook build -d gen", ["/repo/gen"]],
    ["mdbook build guide --dest-dir gen", ["/repo/gen"]],
    ["mdbook serve", ["/repo/book"]],
    ["mdbook watch guide", ["/repo/guide/book"]],
    ["mdbook clean", []],
    ["mdbook test", []],
    ["mdbook --version", []],
    ["docusaurus build", ["/repo/build"]],
    ["docusaurus build website", ["/repo/website/build"]],
    ["docusaurus build --out-dir gen", ["/repo/gen"]],
    ["docusaurus start", []],
    ["docusaurus clear", []],
    ["astro build", ["/repo/dist"]],
    ["astro build --outDir gen", ["/repo/gen"]],
    ["astro build --root site", ["/repo/site/dist"]],
    ["astro dev", []],
    ["astro check", []],
    ["vitepress build", ["/repo/.vitepress/dist"]],
    ["vitepress build docs", ["/repo/docs/.vitepress/dist"]],
    ["vitepress build docs --outDir gen", ["/repo/gen"]],
    ["vitepress dev docs", []],
    ["vitepress preview docs", []],
    ["vuepress build", ["/repo/.vuepress/dist"]],
    ["vuepress build docs", ["/repo/docs/.vuepress/dist"]],
    ["vuepress build docs -d gen", ["/repo/gen"]],
    ["vuepress dev docs", []],
    ["rspress build", ["/repo/doc_build"]],
    ["rspress dev", []],
    ["eleventy", ["/repo/_site"]],
    ["eleventy --output gen", ["/repo/gen"]],
    ["eleventy --input src --output=gen", ["/repo/gen"]],
    ["eleventy --serve", ["/repo/_site"]],
    ["eleventy --watch --output gen", ["/repo/gen"]],
    ["eleventy --dryrun", []],
    ["eleventy --help", []],
    ["npx @11ty/eleventy --output gen", ["/repo/gen"]],
    ["zola build", ["/repo/public"]],
    ["zola build -o gen", ["/repo/gen"]],
    ["zola build --output-dir gen", ["/repo/gen"]],
    ["zola -r site build", ["/repo/site/public"]],
    ["zola check", []],
    ["zola serve", []],
    ["pelican content", ["/repo/output"]],
    ["pelican content -o gen", ["/repo/gen"]],
    ["pelican --output gen -s genconf.py content", ["/repo/gen"]],
    ["pelican --help", []],
    ["hexo generate", ["/repo/public"]],
    ["hexo g", ["/repo/public"]],
    ["hexo --cwd site generate", ["/repo/site/public"]],
    ["hexo clean", []],
    ["hexo server", []],
    ["hexo version", []],
    ["gatsby build", ["/repo/public"]],
    ["gatsby clean", []],
    ["gatsby develop", []],
    ["next build", ["/repo/.next"]],
    ["next build site", ["/repo/site/.next"]],
    ["next dev", []],
    ["next start", []],
    ["nuxt build", ["/repo/.output"]],
    ["nuxt generate", ["/repo/.output/public"]],
    ["nuxi build site", ["/repo/site/.output"]],
    ["nuxt dev", []],
    ["nuxt cleanup", []],
    ["antora antora-playbook.yml", ["/repo/build/site"]],
    ["antora generate antora-playbook.yml", ["/repo/build/site"]],
    ["antora --to-dir gen antora-playbook.yml", ["/repo/gen"]],
    ["antora generate --to-dir=gen --fetch antora-playbook.yml", ["/repo/gen"]],
    ["antora --version", []],
    ["npx antora --to-dir gen playbook.yml", ["/repo/gen"]],
    ["asciidoctor guide.adoc", ["/repo/guide.html"]],
    ["asciidoctor docs/guide.adoc", ["/repo/docs/guide.html"]],
    ["asciidoctor -D gen docs/guide.adoc", ["/repo/gen/guide.html"]],
    ["asciidoctor --destination-dir gen guide.adoc", ["/repo/gen/guide.html"]],
    ["asciidoctor -o gen/guide.html guide.adoc", ["/repo/gen/guide.html"]],
    ["asciidoctor -a toc -b docbook5 guide.adoc", ["/repo/guide.xml"]],
    ["asciidoctor -b manpage guide.adoc", ["/repo/guide.1"]],
    ["asciidoctor a.adoc b.adoc", ["/repo/a.html","/repo/b.html"]],
    ["asciidoctor -o - guide.adoc", []],
    ["asciidoctor -", []],
    ["asciidoctor-pdf guide.adoc", ["/repo/guide.pdf"]],
    ["asciidoctor-pdf -D gen guide.adoc", ["/repo/gen/guide.pdf"]],
    ["asciidoctor --version", []],
    ["doxygen", ["/repo/html"]],
    ["doxygen gen/Doxyfile", ["/repo/html"]],
    ["doxygen -g gen/Doxyfile", ["/repo/gen/Doxyfile"]],
    ["doxygen -g", ["/repo/Doxyfile"]],
    ["doxygen -u gen/Doxyfile", ["/repo/gen/Doxyfile"]],
    ["doxygen -x gen/Doxyfile", []],
    ["doxygen -v", []],
    ["rustdoc src/lib.rs", ["/repo/doc"]],
    ["rustdoc --out-dir gen src/lib.rs", ["/repo/gen"]],
    ["rustdoc --crate-name gen src/lib.rs", ["/repo/doc"]],
    ["rustdoc --test src/lib.rs", []],
    ["cargo doc", ["/repo/target/doc"]],
    ["cargo doc --no-deps", ["/repo/target/doc"]],
    ["cargo doc --target-dir gen", ["/repo/gen/doc"]],
    ["cargo doc --manifest-path site/Cargo.toml", ["/repo/site/target/doc"]],
    ["cargo build", []],
    ["cargo test", []],
    ["javadoc -d gen com.example", ["/repo/gen"]],
    ["javadoc -dgen -sourcepath src com.example", ["/repo/gen"]],
    ["javadoc com.example", ["/repo"]],
    ["javadoc -windowtitle gen -d out com.example", ["/repo/out"]],
    ["javadoc -version", []],
    ["pdoc -o gen mymodule", ["/repo/gen"]],
    ["pdoc --output-dir gen mymodule", ["/repo/gen"]],
    ["pdoc mymodule", []],
    ["pdoc --help", []],
    ["honkit build", ["/repo/_book"]],
    ["honkit build book gen", ["/repo/gen"]],
    ["gitbook build book", ["/repo/book/_book"]],
    ["honkit serve", ["/repo/_book"]],
    ["quarto render", []],
    ["quarto render --output-dir gen", ["/repo/gen"]],
    ["quarto render report.qmd --output gen/report.html", ["/repo/gen/report.html"]],
    ["quarto preview", []],
    ["lektor build -O gen", ["/repo/gen"]],
    ["lektor build", []],
    ["lektor serve", []],
    ["nikola build", ["/repo/output"]],
    ["nikola check", []],
    ["nikola serve", []],
    ["pnpm dlx hugo -d gen", ["/repo/gen"]],
    ["yarn astro build --outDir gen", ["/repo/gen"]],
    ["uvx mkdocs build -d gen", ["/repo/gen"]],
    ["pipx run pelican -o gen content", ["/repo/gen"]],
    ["sudo hugo -d gen", ["/repo/gen"]],
    ["cd docs && mkdocs build", ["/repo/docs/site"]],
    ["hugo -d gen && echo x > gen/f", ["/repo/gen","/repo/gen/f"]],
    ["./node_modules/.bin/astro build --outDir gen", ["/repo/gen"]],
    ["pnpm run build", []],
    ["npm run docs:build", []],
    ["hugo -d $DEST", []],
    ["astro build --outDir $OUT", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
