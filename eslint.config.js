import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, relative, sep } from "node:path"
import js from "@eslint/js"
import react from "@eslint-react/eslint-plugin"
import tailwind from "eslint-plugin-better-tailwindcss"
import boundaries from "eslint-plugin-boundaries"
import reactHooks from "eslint-plugin-react-hooks"
import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"
import vibelang from "vibelang/eslint"
import { designSystem } from "./vibestack/design/eslint.ts"
import { parseTokens } from "./vibestack/design/tokens.ts"

const stack = 'AGENTS.md, "The stack"'
const monorepo = 'CONTRIBUTING.md, "The monorepo"'
const banned = ["redux", "react-redux", "zustand", "mobx", "jotai", "recoil", "valtio", "xstate", "vue", "svelte", "jest"]
const scopes = ["reduxjs", "angular", "xstate", "vue", "sveltejs", "jest"]
// Each workspace package's `exports` beyond its root: "@repo/design-system/theme.css", "@repo/backend/live". A directory
// without a package.json is no workspace package (pnpm-workspace.yaml). A subpath pattern such as "./chain/*" matches
// one or more non-traversal path segments, as Node package exports do.
const exported = ["apps", "packages"].flatMap((parent) => readdirSync(parent).filter((dir) => existsSync(`${parent}/${dir}/package.json`)).flatMap((dir) => {
  const { name, exports = {} } = JSON.parse(readFileSync(`${parent}/${dir}/package.json`, "utf8"))
  return Object.keys(exports).filter((key) => key !== ".").map((key) => `${name}/${key.slice(2)}`.split("*").map((part) => RegExp.escape(part)).join("(?!\\.\\.?(?:/|$))[^/]+(?:/(?!\\.\\.?(?:/|$))[^/]+)*"))
}))
// Files copied byte for byte from development and pinned by SHA-256 in frozen.json: records, never linted or rewritten.
const frozen = JSON.parse(readFileSync(`${import.meta.dirname}/frozen.json`, "utf8")).ignore
// ARCHITECTURE D14: a signing key is reached only from its own src/signer/ and that key's Worker or program entry.
const custody = "A signing key stays in its app's src/signer/ and its own entry (ARCHITECTURE D14)"
const signing = {
  patterns: [
    { regex: "^viem/accounts(?:/|$)", message: custody },
    { regex: "(?:^|/)signer(?:/|$)", message: custody },
  ],
}
const curves = ["ed25519", "ed25519ph", "ed25519ctx", "secp256k1", "schnorr", "p256"]
const signingProperties = ["sign", "keygen", "getPublicKey"]
const signs = curves.flatMap((object) => signingProperties.map((property) => ({ object, property, message: custody })))
// The restricted-import and restricted-property rules above see only a static import and a curve
// under its own name. This rule covers the same boundary written dynamically or through an alias:
// import() and require() of a restricted module, and sign/keygen/getPublicKey reached through an
// aliased or namespace curve binding. A curve under its own name stays with the rules above, so
// nothing is reported twice — except destructuring a signing function off it, which the property
// rule cannot see.
const custodyRule = {
  meta: {
    type: "problem",
    schema: [{
      type: "object",
      properties: {
        imports: { type: "array", items: { type: "string" } },
        signing: { type: "boolean" },
      },
      additionalProperties: false,
    }],
  },
  create: (context) => {
    const options = context.options[0] ?? {}
    const importPatterns = (options.imports ?? signing.patterns.map((pattern) => pattern.regex)).map((pattern) => new RegExp(pattern))
    const checkSigning = options.signing !== false
    const dynamicImports = []
    const curveLocals = new Set()
    const namespaceLocals = new Set()
    const aliases = []
    const namespaceAliases = []
    const members = []
    const destructures = []
    // A specifier or property written as concatenated or templated constants is still
    // statically decidable, so fold it; a genuinely dynamic form stays unresolved.
    const constantText = (node) => {
      if (node?.type === "Literal" && typeof node.value === "string") return node.value
      if (node?.type === "TemplateLiteral") {
        let text = ""
        for (let index = 0; index < node.quasis.length; index += 1) {
          const cooked = node.quasis[index].value.cooked
          if (typeof cooked !== "string") return undefined
          text += cooked
          if (index < node.expressions.length) {
            const part = constantText(node.expressions[index])
            if (part === undefined) return undefined
            text += part
          }
        }
        return text
      }
      if (node?.type === "BinaryExpression" && node.operator === "+") {
        const left = constantText(node.left)
        const right = constantText(node.right)
        return left === undefined || right === undefined ? undefined : left + right
      }
      return undefined
    }
    const propertyName = (node) => node.computed
      ? constantText(node.property) ?? (node.property.type === "Literal" ? node.property.value : undefined)
      : node.property.name
    const sourceText = constantText
    const nobleSource = (node) => {
      const expr = node?.type === "AwaitExpression" ? node.argument : node
      const source = expr?.type === "ImportExpression" ? sourceText(expr.source) : undefined
      return typeof source === "string" && source.startsWith("@noble/curves/") ? source : undefined
    }
    const bindPattern = (pattern, init) => {
      if (pattern.type === "Identifier") {
        if (init?.type === "Identifier") aliases.push({ local: pattern.name, init: init.name })
        else if (nobleSource(init)) namespaceLocals.add(pattern.name)
        else if (init?.type === "MemberExpression" && curves.includes(propertyName(init))) {
          if (nobleSource(init.object)) curveLocals.add(pattern.name)
          else if (init.object.type === "Identifier") namespaceAliases.push({ local: pattern.name, init: init.object.name })
        }
        return
      }
      if (pattern.type !== "ObjectPattern") return
      for (const property of pattern.properties) {
        if (property.type !== "Property") continue
        const key = property.computed ? constantText(property.key) : property.key.name ?? property.key.value
        if (signingProperties.includes(key)) destructures.push({ node: property, init })
        if (curves.includes(key) && property.value.type === "Identifier") {
          if (nobleSource(init)) curveLocals.add(property.value.name)
          else if (init?.type === "Identifier") namespaceAliases.push({ local: property.value.name, init: init.name })
        }
      }
    }
    return {
      ImportDeclaration: (node) => {
        if (typeof node.source.value !== "string" || !node.source.value.startsWith("@noble/curves/")) return
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportNamespaceSpecifier") namespaceLocals.add(specifier.local.name)
          else if (specifier.type === "ImportSpecifier" && curves.includes(specifier.imported.name ?? specifier.imported.value)) {
            curveLocals.add(specifier.local.name)
          }
        }
      },
      ImportExpression: (node) => dynamicImports.push({ node, source: sourceText(node.source) }),
      CallExpression: (node) => {
        if (node.callee.type === "Identifier" && node.callee.name === "require") {
          dynamicImports.push({ node, source: sourceText(node.arguments[0]) })
        }
      },
      VariableDeclarator: (node) => bindPattern(node.id, node.init),
      AssignmentExpression: (node) => bindPattern(node.left, node.right),
      MemberExpression: (node) => members.push(node),
      "Program:exit": () => {
        for (const { node, source } of dynamicImports) {
          if (typeof source === "string" && importPatterns.some((pattern) => pattern.test(source))) {
            context.report({ node, message: custody })
          }
        }
        if (!checkSigning) return
        let grew = true
        while (grew) {
          grew = false
          for (const { local, init } of aliases) {
            if (curveLocals.has(init) && !curveLocals.has(local)) { curveLocals.add(local); grew = true }
            if (namespaceLocals.has(init) && !namespaceLocals.has(local)) { namespaceLocals.add(local); grew = true }
          }
          for (const { local, init } of namespaceAliases) {
            if (namespaceLocals.has(init) && !curveLocals.has(local)) { curveLocals.add(local); grew = true }
          }
        }
        const aliasedCurve = (name) => curveLocals.has(name) && !curves.includes(name)
        for (const node of members) {
          if (!signingProperties.includes(propertyName(node))) continue
          const object = node.object
          if (object.type === "Identifier" && aliasedCurve(object.name)) context.report({ node, message: custody })
          else if (object.type === "MemberExpression" && object.object.type === "Identifier"
            && namespaceLocals.has(object.object.name) && curves.includes(propertyName(object))) {
            context.report({ node, message: custody })
          }
        }
        for (const { node, init } of destructures) {
          // Destructuring is invisible to no-restricted-properties, so a curve under its own
          // name is reported here too, not only through an alias.
          if (init?.type === "Identifier" && curveLocals.has(init.name)) context.report({ node, message: custody })
          else if (init?.type === "MemberExpression" && curves.includes(propertyName(init))
            && (nobleSource(init.object)
              || (init.object.type === "Identifier" && namespaceLocals.has(init.object.name)))) {
            context.report({ node, message: custody })
          }
        }
      },
    }
  },
}
// The attester, keeper and fee-wallet keys, and the referral root poster, each with its own entry.
const keys = ["apps/settlement/src/signer/**", "apps/fees/src/signer/**", "apps/settlement/src/workers/{attester,keeper,prizeSigner}.*", "apps/settlement/src/keeper/{signer,solana}.*", "apps/fees/src/workers/feeConverter.*", "apps/fees/src/workers/submissionFee.*"]
const poster = ["apps/settlement/src/signer/rootPoster*", "apps/settlement/src/programs/referralRoots.*", "apps/settlement/src/workers/referralAccrual.*"]
const imports = {
  patterns: [
    // A package, its subpaths and its family: zustand/middleware, redux-saga, @angular/core.
    { regex: `^(?:@(?:${scopes.join("|")})/|(?:${banned.join("|")})(?:[/-]|$))`, message: `Not part of the stack: ${stack}.` },
    { regex: `^(?!(?:${exported.join("|")})$)@repo/[^/]+/`, message: `Import a workspace package by a path its "exports" names: ${monorepo}.` },
  ],
}
const noReact = { patterns: [...imports.patterns, { regex: "^react(?:-dom)?(?:/|$)", message: `Tool and domain code does not import React: ${monorepo}.` }] }
// What no tsconfig.json includes, so the type-aware rules cannot see it.
const untyped = ["*.{js,ts}", "deploy/**", "**/*.mjs", "**/.storybook/**", "packages/design-system/**", "vibestack/design/test/**", "vibestack/stories/test/**"]
// Every React interface: Studio's page is built on the same theme (vibestack/studio/vite.config.ts).
const tsx = ["packages/ui/**/*.{ts,tsx}", "packages/frontend/**/*.{ts,tsx}", "apps/**/*.{ts,tsx}", "vibestack/studio/src/page/**/*.{ts,tsx}"]
const design = "packages/design-system"
const writing = 'AGENTS.md, "Writing code"'
const citation = String.raw`spec\/\S+\.md, "(?:[^"]|"(?=[^\s"';),\`])[^"]*")+"`
const suppressible = String.raw`(?!code\/|no-console\b)[\w@/-]+`
const cited = new RegExp(String.raw`^\s*${citation}(?:; ${citation})*\s*$`)
const suppression = new RegExp(String.raw`^ eslint-disable(?:-next-line|-line)? ${suppressible}(?:, ${suppressible})* -- \S`)
const configs = [suppression, /^ eslint-enable\b/]
const throwsType = String.raw`[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*`
const throwsDirective = new RegExp(String.raw`^\*(?:[\s*]*@throws \{[ \t]*${throwsType}(?:[ \t]*\|[ \t]*${throwsType})*[ \t]*\})+[\s*]*$`)
const directives = {
  Line: [cited, suppression, /^@ (?:backend|requires|ensures|invariant|decreases|assert|pure|type|ghost)(?: |$)/, /^\/ <reference /, /^ @vitest-environment [\w-]+$/],
  Block: [cited, ...configs, /^\*(?:[\s*]*@(?:model|design) \S+)+[\s*]*$/, throwsDirective],
  Shebang: [/^/],
}
const inline = /^\s*(?:eslint(?:-[a-z]+)*|exported|globals?)(?:\s|$)/
const guarded = (parser) => ({
  meta: { name: `${parser.meta.name} with code/inline`, version: parser.meta.version },
  parseForESLint: (text, options) => {
    const parsed = parser.parseForESLint(text, options)
    const loose = parsed.ast.comments.find((comment) => inline.test(comment.value) && !configs.some((form) => form.test(comment.value)))
    if (loose) throw Object.assign(new SyntaxError(`Inline config here is only "eslint-disable[-next-line|-line] <rule>, … -- <reason>", never for code/* or no-console, and "eslint-enable" (${writing}).`), { lineNumber: loose.loc.start.line, column: loose.loc.start.column + 1 })
    return parsed
  },
})
const within = (node) => Boolean(node) && (/Function/.test(node.type) || within(node.parent))
const documented = (context, comment) => context.options[0]?.jsdoc && comment.type === "Block" && comment.value.startsWith("*") && !within(context.sourceCode.getNodeByRangeIndex(comment.range[0]))
const left = { type: "object", additionalProperties: { type: "integer", minimum: 1 } }
const excess = (context, node, found, kind) => {
  const rel = relative(context.cwd, context.filename).split(sep).join("/")
  const limits = context.options[0]?.left
  const allowed = limits && Object.hasOwn(limits, rel) ? limits[rel] : 0
  if (found.length > allowed) found.forEach((problem) => context.report(problem))
  else if (allowed > 0 && found.length < allowed) context.report({ node, message: found.length ? `Stale ${kind} ratchet (${allowed}) for "${rel}": ${found.length} remain; lower it to ${found.length}.` : `Stale ${kind} ratchet (${allowed}) for "${rel}": 0 remain; remove it.` })
}
const comments = {
  meta: { type: "problem", schema: [{ type: "object", properties: { jsdoc: { type: "boolean" }, left }, additionalProperties: false }] },
  create: (context) => ({
    Program: (node) => excess(context, node, context.sourceCode.getAllComments()
      .filter((comment) => !directives[comment.type].some((directive) => directive.test(comment.value)) && !documented(context, comment))
      .map((comment) => ({ loc: comment.loc, message: `No code comments: only spec citations and tool directives (${writing}).` })), "commented"),
  }),
}
const uses = (names) => `:matches(Identifier[name=${names}]:not(ImportSpecifier[imported.name=${names}] > Identifier.local):not(ObjectExpression > Property[computed=false][shorthand=false] > Identifier.key), MemberExpression[computed=true] > Literal.property[value=${names}])`
const scheduling = {
  [uses(/^use(?:Layout|Insertion)?Effect$/)]: `No effect hooks: shared state lives in the spec-backed Machine (${writing}).`,
  [uses(/^(?:setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame|requestIdleCallback)$/)]: `No timers: wait with Effect in VibeLang, or let the Machine say when (${writing}).`,
}
const effects = {
  meta: { type: "problem", schema: [{ type: "object", properties: { left }, additionalProperties: false }] },
  create: (context) => {
    const found = []
    return { ...Object.fromEntries(Object.entries(scheduling).map(([selector, message]) => [selector, (node) => found.push({ node, message })])), "Program:exit": (node) => excess(context, node, found, "scheduled") }
  },
}
const warningTerm = /\b(?:todo|fixme|legacy|deprecated)\b/i
const warnings = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    Program: () => {
      for (const comment of context.sourceCode.getAllComments()) {
        if (cited.test(comment.value)) continue
        const match = warningTerm.exec(comment.value)
        if (match) context.report({ loc: comment.loc, message: `Unexpected '${match[0].toLowerCase()}' comment (${writing}).` })
      }
    },
  }),
}
const stem = (name) => name.replace(/\.[^.]*$/, "")
const casing = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    Program: (node) => {
      const own = stem(basename(context.filename))
      for (const entry of readdirSync(dirname(context.filename), { withFileTypes: true })) {
        const other = stem(entry.name)
        if (entry.isFile() && other !== own && other.toLowerCase() === own.toLowerCase()) context.report({ node, message: `"${basename(context.filename)}" and "${entry.name}" differ only in case and compile to the same file on a case-insensitive filesystem; rename one.` })
      }
    },
  }),
}
const code = { rules: { casing, comments, custody: custodyRule, effects, warnings } }
const own = ["apps/**", "packages/**"]
const commented = {}
const scheduled = {}


// The tool reads Quint's JSON and the TypeScript compiler API as `any` at its boundaries; packages and apps stay strict.
const loose = Object.fromEntries(["no-explicit-any", "no-unsafe-argument", "no-unsafe-assignment", "no-unsafe-call", "no-unsafe-member-access", "no-unsafe-return"].map((rule) => [`@typescript-eslint/${rule}`, "off"]))

export default defineConfig(
  // Generated or disposable, and .claude/worktrees holds other checkouts of this repository.
  globalIgnores(["**/gen/", "!vibestack/gen/", "**/.build/", "**/.vibe/", "**/dist/", "**/.cache/", "**/.spec-cache/", "**/.alchemy/", "**/.wrangler/", "**/generated/", "**/storybook-static/", "**/test/fixture/", "**/test/fixtures/", "vibestack/examples/", "vibestack/fixtures/", "prototype/", ".claude/", ".lemmascript/", ".studio/", ".turbo/", ".worktrees/", "_apalache-out/", ...frozen]),
  { linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" } },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { boundaries, code },
    settings: {
      "boundaries/elements": [
        { type: "package", pattern: ["packages/*", "apps/*"], capture: ["name"] },
        { type: "studio", pattern: "vibestack/studio" },
        { type: "tool", pattern: "vibestack" },
      ],
    },
    rules: {
      "no-restricted-imports": ["error", imports],
      // Signer custody is its own rule, so the stack rule's per-file variants above and below leave it in place.
      "@typescript-eslint/no-restricted-imports": ["error", signing],
      "no-restricted-properties": ["error", ...signs],
      "code/custody": "error",
      // A relative path stays inside its package; the tool and Studio, which ships inside it, import each other.
      "boundaries/dependencies": ["error", {
        default: "disallow",
        policies: [
          { from: { element: { type: "package" } }, allow: { to: { element: { type: "package", captured: { name: "{{ from.element.captured.name }}" } } } } },
          { from: { element: { types: ["tool", "studio"] } }, allow: { to: { element: { types: ["tool", "studio"] } } } },
        ],
      }],
      // Nor does it reach a file outside every package and the tool.
      "boundaries/no-unknown-dependencies": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "@typescript-eslint/no-unused-expressions": ["error", { allowShortCircuit: true, allowTernary: true }],
      // node:test runs what `test` and `describe` return; an async event listener is awaited by nobody by design.
      "@typescript-eslint/no-floating-promises": ["error", { allowForKnownSafeCalls: [{ from: "package", package: "node:test", name: ["test", "describe", "it"] }] }],
      "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { arguments: false } }],
      // Regular expressions here match the tools' column-aligned output, where literal spaces read as the output does.
      "no-regex-spaces": "off",
      // AGENTS.md, "Writing code": one path, so nothing is left for later or kept beside its replacement.
      "code/warnings": "error",
      "code/casing": "error",
    },
  },
  { files: untyped, extends: [tseslint.configs.disableTypeChecked] },
  // A ratchet at today's longest (Studio's server); a test's describe block holds its cases.
  { ignores: ["**/test/**", "vibestack/selftest.ts", "vibestack/selftests/**"], rules: { "max-lines-per-function": ["error", { max: 250, skipBlankLines: true, skipComments: true }] } },
  {
    files: ["vibestack/**"],
    ignores: ["**/*.tsx"],
    rules: {
      ...loose,
      // `value!` after a check the compiler cannot follow is this code's style, also where a later TypeScript made it redundant.
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      // `unknown | Promise<unknown>` and `Json | undefined` document intent although `unknown` and `any` absorb the rest.
      "@typescript-eslint/no-redundant-type-constituents": "off",
      // The TypeScript API compares masked flags: `(flags & NodeFlags.BlockScoped) === NodeFlags.Const`.
      "@typescript-eslint/no-unsafe-enum-comparison": "off",
      // Node types execFile's error as an intersection of Omit<>s, which the rule does not see is an Error.
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      // The compiler host's methods and a driver's functions are passed around as plain functions that use no `this`.
      "@typescript-eslint/unbound-method": "off",
      // Studio's DOM helpers stringify attribute values and children typed `unknown`.
      "@typescript-eslint/no-base-to-string": "off",
    },
  },
  // VibeLang's parser gives .vibe files typescript-eslint's tree without a program, so the rules that need types stay off: `vibelang --noEmit` checks them.
  // VibeLang compiles `schema` fields and `try Service` into runtime value references that appear as type references in the ESTree, so consistent-type-imports cannot run on .vibe files.
  { files: ["**/*.{vibe,vibex}"], extends: [tseslint.configs.disableTypeChecked], languageOptions: { parser: vibelang, parserOptions: { projectService: false } }, rules: { ...tseslint.configs.eslintRecommended.rules, "@typescript-eslint/consistent-type-imports": "off" } },
  // React belongs to interfaces: the tools apart from Studio's page, and schemas, contracts, drivers and the shell everywhere, do without it.
  // @repo/ui's drivers are the exception: they mount its React components to check them against their specs.
  {
    files: ["vibestack/**", "**/*.{schema,contract}.ts", "**/test/drivers/**", "**/*.vibe"],
    ignores: ["vibestack/studio/src/page/**", "packages/ui/test/drivers/**"],
    rules: { "no-restricted-imports": ["error", noReact] },
  },
  // A key's own files may sign, but never reach the root poster's module; the poster's files are its own; tests and the
  // local-chain fakes sign as the wallets they play and never ship in a Worker bundle.
  { files: keys, ignores: poster, rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ regex: "(?:^|/)rootPoster", message: custody }] }], "no-restricted-properties": "off", "code/custody": ["error", { imports: ["(?:^|/)rootPoster"], signing: false }] } },
  { files: [...poster, "**/test/**", "packages/platform/src/testing/**"], rules: { "@typescript-eslint/no-restricted-imports": "off", "no-restricted-properties": "off", "code/custody": "off" } },
  // eslint-plugin-react-hooks owns the rules both plugins ship; @eslint-react adds the rest.
  {
    files: ["**/*.tsx"],
    extends: [react.configs["recommended-type-checked"], reactHooks.configs.flat.recommended],
    rules: Object.fromEntries(Object.keys(reactHooks.rules).filter((rule) => `@eslint-react/${rule}` in react.configs["recommended-type-checked"].rules).map((rule) => [`@eslint-react/${rule}`, "off"])),
  },
  // vibestack/design/eslint.ts: token classes only, read from the theme `pnpm --filter @repo/design-system build` writes.
  {
    files: tsx,
    extends: [designSystem({ tailwind, tokens: parseTokens(JSON.parse(readFileSync(`${design}/tokens.json`, "utf8"))), entryPoint: `${import.meta.dirname}/${design}/generated/theme.css` })],
    settings: { "better-tailwindcss": { cwd: design } },
  },
  // @repo/ui holds the form controls and dialogs every interface uses.
  {
    files: tsx,
    ignores: ["packages/ui/**"],
    rules: {
      "no-restricted-globals": ["error", ...["alert", "confirm", "prompt"].map((name) => ({ name, message: "Use Dialog or Alert from @repo/ui." }))],
      "no-restricted-syntax": ["error", { selector: "JSXOpeningElement[name.name=/^(input|textarea)$/]", message: "Use Input, Textarea or Checkbox from @repo/ui." }],
    },
  },
  { files: own, ignores: ["**/*.{vibe,vibex}"], languageOptions: { parser: guarded(tseslint.parser) } },
  { files: ["{apps,packages}/**/*.{vibe,vibex}"], languageOptions: { parser: guarded(vibelang) } },
  { files: own, rules: { "no-console": "error", "code/comments": ["error", { left: commented }], "code/effects": ["error", { left: scheduled }] } },
  { files: ["packages/ui/src/components/**"], ignores: ["**/*.meta.tsx"], rules: { "code/comments": ["error", { jsdoc: true, left: commented }] } },
)

if (import.meta.main) {
  const { spawnSync } = await import("node:child_process")
  const { constants } = await import("node:os")
  const { default: process } = await import("node:process")
  const vibeFiles = "**/*.{vibe,vibex}"
  const groups = [
    ["packages/frontend"],
    ["packages/cli", "packages/contracts", "packages/design-system", "packages/platform", "packages/ports", "packages/ui"],
    ["apps/app", "apps/backend", "apps/contributor", "apps/fees", "apps/operations"],
    ["apps/points", "apps/security", "apps/settlement", "apps/slopbot"],
  ]
  const ignoreVibe = ["--ignore-pattern", vibeFiles]
  const ignoreGroups = groups.flat().flatMap((dir) => ["--ignore-pattern", `${dir}/`])
  const extra = process.argv.slice(2)
  const hasTarget = extra.some((arg) => !arg.startsWith("-"))
  const passes = extra.length
    ? [[...(hasTarget ? [] : ["."]), "--max-warnings", "0", ...extra]]
    : [
      [vibeFiles, "--no-error-on-unmatched-pattern", "--max-warnings", "0"],
      ...groups.map((group) => [...group, ...ignoreVibe, "--no-error-on-unmatched-pattern", "--max-warnings", "0"]),
      [".", ...ignoreVibe, ...ignoreGroups, "--max-warnings", "0"],
    ]
  let status = 0
  for (const args of passes) {
    const result = spawnSync("eslint", args, { stdio: "inherit" })
    if (result.error) throw result.error
    if (result.signal) {
      status = 128 + constants.signals[result.signal]
      break
    }
    status = Math.max(status, result.status ?? 2)
  }
  process.exitCode = status
}
