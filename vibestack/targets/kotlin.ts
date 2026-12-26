import fs from "node:fs";
import path from "node:path";
import { entry, recall, store } from "../cache.ts";
import { cacheDirectory } from "../config.ts";
import { SENDER } from "../gen/classify.ts";
import { writeWhole } from "../run.ts";
import type { TestProfile } from "../testing/profile.ts";
import { digest, fileDigestIfExists } from "../util.ts";
import {
  collectOwnerFiles,
  computeOwnerFastStamps,
  computeOwnerFingerprint,
  findBinaryIn,
  probeToolVersion,
} from "./shared.ts";
import {
  deriveNativeNames,
  executeNativeReplayBinary,
  extractNativeModuleSpec,
  formatRuleChecks,
  nativeMissingToolOutcome,
  prepareNativeReplayContext,
  runNativeExecOutcome,
  runOwnerCustomTestCommand,
  selectEmittableNativeModels,
  toNativePascal,
  translateNativeExpr,
  type NativeExprDialect,
  type NativeField,
  type NativeModuleSpec,
  type NativeRecordDef,
  type NativeType,
} from "./swift.ts";
import type {
  EmitContext,
  EmitResult,
  EmittedFile,
  ModuleIR,
  ReplayRequest,
  StageOutcome,
  TargetBackend,
  TargetFingerprint,
  TestRequest,
  TypecheckRequest,
} from "./types.ts";

const KOTLIN_KEYWORDS = new Set([
  "as", "break", "class", "continue", "do", "else", "false", "for", "fun", "if", "in",
  "interface", "is", "null", "object", "package", "return", "super", "this", "throw",
  "true", "try", "typealias", "typeof", "val", "var", "when", "while",
]);

function ktIdent(name: string): string {
  const clean = name.replace(/[^A-Za-z0-9_]/g, "_");
  const safe = /^[0-9]/.test(clean) ? `_${clean}` : clean || "_item";
  return KOTLIN_KEYWORDS.has(safe) ? `\`${safe}\`` : safe;
}

function ktTypeStr(t: NativeType): string {
  switch (t.kind) {
    case "bool": return "Boolean";
    case "int64": return "Long";
    case "string": return "String";
    case "list": return `List<${ktTypeStr(t.elem)}>`;
    case "set": return `Set<${ktTypeStr(t.elem)}>`;
    case "map": return `Map<${ktTypeStr(t.key)}, ${ktTypeStr(t.value)}>`;
    case "named": return t.name;
  }
}

function kotlinExprDialect(): NativeExprDialect {
  return {
    boolLit: (v) => (v ? "true" : "false"),
    intLit: (v) => `${v}L`,
    strLit: (v) => JSON.stringify(v),
    ident: ktIdent,
    enumRef: (enumName, variant) => `${enumName}.${toNativePascal(variant)}`,
    taggedCtor: (unionName, variant, fields) => {
      const v = toNativePascal(variant);
      return fields.length
        ? `${unionName}.${v}(${fields.map((f) => `${ktIdent(f.name)} = ${f.expr}`).join(", ")})`
        : `${unionName}.${v}`;
    },
    recordCtor: (recordName, fields) =>
      `${recordName}(${fields.map((f) => `${ktIdent(f.name)} = ${f.expr}`).join(", ")})`,
    recordUpdate: (baseExpr, updates) =>
      `(${baseExpr}).copy(${updates.map((u) => `${ktIdent(u.name)} = ${u.expr}`).join(", ")})`,
    fieldAccess: (baseExpr, fieldName) => `(${baseExpr}).${ktIdent(fieldName)}`,
    listLit: (elems) => (elems.length ? `listOf(${elems.join(", ")})` : "emptyList()"),
    setLit: (elems) => (elems.length ? `setOf(${elems.join(", ")})` : "emptySet()"),
    mapLit: (entries) => (entries.length ? `mapOf(${entries.map(([k, v]) => `(${k}) to (${v})`).join(", ")})` : "emptyMap()"),
    letExpr: (name, valExpr, bodyExpr) => `run { val ${ktIdent(name)} = ${valExpr}; ${bodyExpr} }`,
    iteExpr: (c, t, f) => `(if (${c}) (${t}) else (${f}))`,
    notExpr: (a) => `(!(${a}))`,
    listAppend: (l, item) => `((${l}) + listOf(${item}))`,
    listConcat: (a, b) => `((${a}) + (${b}))`,
    listLength: (l) => `(${l}).size.toLong()`,
    setSize: (s) => `(${s}).size.toLong()`,
    contains: (coll, item, isMapKeys) => (isMapKeys ? `(${coll}).containsKey(${item})` : `(${coll}).contains(${item})`),
    mapPut: (map, k, v) => `((${map}) + ((${k}) to (${v})))`,
    mapGet: (map, k) => `(${map}).getValue(${k})`,
    mapKeys: (map) => `(${map}).keys`,
    setUnion: (a, b) => `((${a}) union (${b}))`,
    setIntersect: (a, b) => `((${a}) intersect (${b}))`,
    setExclude: (a, b) => `((${a}) - (${b}))`,
    callHelper: (name, args) => `${ktIdent(name)}(${args.join(", ")})`,
  };
}

function ktEncodeExpr(t: NativeType, expr: string): string {
  switch (t.kind) {
    case "bool": return `(${expr}).toString()`;
    case "int64": return `(${expr}).toString()`;
    case "string": return `_jsonStr(${expr})`;
    case "list":
    case "set":
      return `(${expr}).joinToString(",", "[", "]") { _it -> ${ktEncodeExpr(t.elem, "_it")} }`;
    case "map":
      return `(${expr}).entries.joinToString(",", "{", "}") { (_k, _v) -> "\${_jsonStr(_k.toString())}:\${${ktEncodeExpr(t.value, "_v")}}" }`;
    case "named":
      if (t.target === "enum") return `_jsonStr((${expr}).name)`;
      return `_encode_${t.name}(${expr})`;
  }
}

function ktDecodeExpr(t: NativeType, expr: string): string {
  switch (t.kind) {
    case "bool": return `(${expr} as? Boolean ?: return null)`;
    case "int64": return `(_asLong(${expr}) ?: return null)`;
    case "string": return `(${expr} as? String ?: return null)`;
    case "list":
      return `((${expr} as? List<*>)?.map { _it -> ${ktDecodeExpr(t.elem, "_it")} } ?: return null)`;
    case "set":
      return `((${expr} as? List<*>)?.map { _it -> ${ktDecodeExpr(t.elem, "_it")} }?.toSet() ?: return null)`;
    case "map":
      return `((${expr} as? Map<*, *>)?.entries?.associate { (_k, _v) -> (${ktDecodeExpr(t.key, "_k")}) to (${ktDecodeExpr(t.value, "_v")}) } ?: return null)`;
    case "named":
      if (t.target === "enum") return `((${expr} as? String)?.let { _s -> ${t.name}.entries.firstOrNull { it.name == _s } } ?: return null)`;
      return `(_decode_${t.name}(${expr}) ?: return null)`;
  }
}

const KT_JOIN_PAIR = 'joinToString(",", "{", "}") { (_k, _v) -> "${_jsonStr(_k)}:$_v" }';

function emitKtRecordJsonHelpers(r: NativeRecordDef): string[] {
  const encFields = r.fields.map((f) => `${JSON.stringify(f.name)} to ${ktEncodeExpr(f.type, `v.${ktIdent(f.name)}`)}`);
  const decFields = r.fields.map((f) => `            ${ktIdent(f.name)} = ${ktDecodeExpr(f.type, `obj[${JSON.stringify(f.name)}]`)}`);
  return [
    `    private fun _encode_${r.name}(v: ${r.name}): String = listOf(${encFields.join(", ")}).${KT_JOIN_PAIR}`,
    `    private fun _decode_${r.name}(raw: Any?): ${r.name}? {`,
    "        val obj = raw as? Map<*, *> ?: return null",
    `        return ${r.name}(`,
    decFields.join(",\n"),
    "        )",
    "    }",
    "",
  ];
}

function emitKtStdlibJsonCodec(): string[] {
  return [
    "    private fun _jsonStr(s: String): String {",
    '        val sb = StringBuilder("\\"")',
    "        for (ch in s) {",
    "            when (ch) {",
    '                \'\\\\\' -> sb.append("\\\\\\\\")',
    '                \'"\' -> sb.append("\\\\\\"")',
    '                \'\\n\' -> sb.append("\\\\n")',
    '                \'\\r\' -> sb.append("\\\\r")',
    '                \'\\t\' -> sb.append("\\\\t")',
    "                else -> sb.append(ch)",
    "            }",
    "        }",
    '        sb.append(\'"\')',
    "        return sb.toString()",
    "    }",
    "",
    "    private fun _asLong(raw: Any?): Long? = when (raw) {",
    "        is Long -> raw",
    "        is Int -> raw.toLong()",
    "        is Number -> raw.toLong()",
    "        is String -> raw.toLongOrNull()",
    "        else -> null",
    "    }",
    "",
    "    private class _JsonParser(private val src: String) {",
    "        private var pos = 0",
    "        private fun skipWs() { while (pos < src.length && src[pos].isWhitespace()) pos++ }",
    "        fun parseRoot(): Any? { skipWs(); val v = parseVal(); skipWs(); return if (pos == src.length) v else null }",
    "        private fun parseVal(): Any? {",
    "            skipWs()",
    "            if (pos >= src.length) return null",
    "            return when (src[pos]) {",
    "                '{' -> parseObj()",
    "                '[' -> parseArr()",
    "                '\"' -> parseStr()",
    "                't' -> if (src.startsWith(\"true\", pos)) { pos += 4; true } else null",
    "                'f' -> if (src.startsWith(\"false\", pos)) { pos += 5; false } else null",
    "                'n' -> if (src.startsWith(\"null\", pos)) { pos += 4; null } else null",
    "                else -> parseNum()",
    "            }",
    "        }",
    "        private fun parseStr(): String? {",
    "            if (pos >= src.length || src[pos] != '\"') return null",
    "            pos++",
    "            val sb = StringBuilder()",
    "            while (pos < src.length) {",
    "                val c = src[pos++]",
    "                if (c == '\"') return sb.toString()",
    "                if (c == '\\\\' && pos < src.length) {",
    "                    when (val esc = src[pos++]) {",
    "                        '\"', '\\\\', '/' -> sb.append(esc)",
    "                        'n' -> sb.append('\\n')",
    "                        'r' -> sb.append('\\r')",
    "                        't' -> sb.append('\\t')",
    "                        'u' -> {",
    "                            val code = if (pos + 4 <= src.length) src.substring(pos, pos + 4).toIntOrNull(16) else null",
    "                            if (code != null) { pos += 4; sb.append(code.toChar()) } else sb.append(esc)",
    "                        }",
    "                        else -> sb.append(esc)",
    "                    }",
    "                } else sb.append(c)",
    "            }",
    "            return null",
    "        }",
    "        private fun parseNum(): Long? {",
    "            val start = pos",
    "            if (pos < src.length && src[pos] == '-') pos++",
    "            while (pos < src.length && src[pos].isDigit()) pos++",
    "            return if (pos > start) src.substring(start, pos).toLongOrNull() else null",
    "        }",
    "        private fun parseArr(): List<Any?>? {",
    "            pos++",
    "            val out = mutableListOf<Any?>()",
    "            skipWs()",
    "            if (pos < src.length && src[pos] == ']') { pos++; return out }",
    "            while (pos < src.length) {",
    "                out.add(parseVal())",
    "                skipWs()",
    "                if (pos < src.length && src[pos] == ',') { pos++; continue }",
    "                if (pos < src.length && src[pos] == ']') { pos++; return out }",
    "                return null",
    "            }",
    "            return null",
    "        }",
    "        private fun parseObj(): Map<String, Any?>? {",
    "            pos++",
    "            val out = LinkedHashMap<String, Any?>()",
    "            skipWs()",
    "            if (pos < src.length && src[pos] == '}') { pos++; return out }",
    "            while (pos < src.length) {",
    "                skipWs()",
    "                val k = parseStr() ?: return null",
    "                skipWs()",
    "                if (pos >= src.length || src[pos] != ':') return null",
    "                pos++",
    "                out[k] = parseVal()",
    "                skipWs()",
    "                if (pos < src.length && src[pos] == ',') { pos++; continue }",
    "                if (pos < src.length && src[pos] == '}') { pos++; return out }",
    "                return null",
    "            }",
    "            return null",
    "        }",
    "    }",
    "",
  ];
}

function emitKtEventEncDec(spec: NativeModuleSpec, eventTy: string): string[] {
  const lines: string[] = [
    `    fun encodeEvent(event: ${eventTy}): String = when (event) {`,
  ];
  for (const t of spec.transitions) {
    const vName = t.pascalName;
    if (t.params.length) {
      const pairs = [
        `"type" to _jsonStr(${JSON.stringify(t.name)})`,
        ...t.params.map((p) => `${JSON.stringify(p.name)} to ${ktEncodeExpr(p.type, `event.${ktIdent(p.name)}`)}`),
      ];
      lines.push(`        is ${eventTy}.${vName} -> listOf(${pairs.join(", ")}).${KT_JOIN_PAIR}`);
    } else {
      lines.push(`        ${eventTy}.${vName} -> "{\\"type\\":\${_jsonStr(${JSON.stringify(t.name)})}}"`);
    }
  }
  if (!spec.transitions.length) {
    lines.push(`        ${eventTy}.Noop -> "{\\"type\\":\\"noop\\"}"`);
  }
  lines.push(
    "    }",
    "",
    `    fun parseEvent(json: String): ${eventTy}? {`,
    "        val obj = _JsonParser(json).parseRoot() as? Map<*, *> ?: return null",
    '        val typeName = obj["type"] as? String ?: return null',
    "        return when (typeName) {",
  );
  for (const t of spec.transitions) {
    const vName = t.pascalName;
    if (t.params.length) {
      const args = t.params.map((p: NativeField) => `${ktIdent(p.name)} = ${ktDecodeExpr(p.type, `obj[${JSON.stringify(p.name)}]`)}`).join(", ");
      lines.push(`            ${JSON.stringify(t.name)} -> ${eventTy}.${vName}(${args})`);
    } else {
      lines.push(`            ${JSON.stringify(t.name)} -> ${eventTy}.${vName}`);
    }
  }
  lines.push("            else -> null", "        }", "    }", "");
  return lines;
}

export function emitKotlinModule(ir: ModuleIR): {
  readonly bridgePath: string;
  readonly bridgeContent: string;
  readonly testPath: string;
  readonly testContent: string;
  readonly files: readonly EmittedFile[];
} {
  const spec = extractNativeModuleSpec(ir);
  const dialect = kotlinExprDialect();
  const { stateTy, eventTy, errorTy, specTy, bridgeTy, stepRetTy } = deriveNativeNames(spec, ktTypeStr, "Long");
  const senderDecl = spec.senderType ? `, by: ${ktTypeStr(spec.senderType)}` : "";
  const senderCall = spec.senderType ? ", by" : "";

  const lines: string[] = [
    `// GENERATED from ${spec.source}; do not edit.`,
    "package vibestack.gen",
    "",
    "import kotlinx.serialization.Serializable",
    "",
    `sealed class ${errorTy}(message: String) : Exception(message) {`,
    `    data object Rejected : ${errorTy}("transition rejected")`,
    `    data class InvalidWire(val detail: String) : ${errorTy}(detail)`,
    "}",
    "",
  ];

  for (const e of spec.enums) {
    lines.push(
      "@Serializable",
      `enum class ${e.name} {`,
      `    ${e.variants.map((v) => toNativePascal(v)).join(", ")};`,
      "}",
      "",
    );
  }

  for (const u of spec.taggedUnions) {
    lines.push("@Serializable", `sealed interface ${u.name} {`);
    for (const v of u.variants) {
      const vn = toNativePascal(v.name);
      if (v.fields.length) {
        lines.push(`    @Serializable data class ${vn}(${v.fields.map((f) => `val ${ktIdent(f.name)}: ${ktTypeStr(f.type)}`).join(", ")}) : ${u.name}`);
      } else {
        lines.push(`    @Serializable data object ${vn} : ${u.name}`);
      }
    }
    lines.push("}", "");
  }

  for (const r of spec.records) {
    lines.push(
      "@Serializable",
      `data class ${r.name}(${r.fields.map((f) => `val ${ktIdent(f.name)}: ${ktTypeStr(f.type)}`).join(", ")})`,
      "",
    );
  }

  lines.push("@Serializable", `sealed interface ${eventTy} {`);
  if (!spec.transitions.length) {
    lines.push(`    @Serializable data object Noop : ${eventTy}`);
  } else {
    for (const t of spec.transitions) {
      if (t.params.length) {
        lines.push(`    @Serializable data class ${t.pascalName}(${t.params.map((p) => `val ${ktIdent(p.name)}: ${ktTypeStr(p.type)}`).join(", ")}) : ${eventTy}`);
      } else {
        lines.push(`    @Serializable data object ${t.pascalName} : ${eventTy}`);
      }
    }
  }
  lines.push("}", "");

  lines.push(`object ${specTy} {`);
  lines.push(...emitKtStdlibJsonCodec());

  for (const u of spec.taggedUnions) {
    lines.push(`    private fun _encode_${u.name}(v: ${u.name}): String = when (v) {`);
    for (const v of u.variants) {
      const vn = toNativePascal(v.name);
      if (v.fields.length) {
        const pairs = [
          `"tag" to _jsonStr(${JSON.stringify(v.name)})`,
          ...v.fields.map((f) => `${JSON.stringify(f.name)} to ${ktEncodeExpr(f.type, `v.${ktIdent(f.name)}`)}`),
        ];
        lines.push(`        is ${u.name}.${vn} -> listOf(${pairs.join(", ")}).${KT_JOIN_PAIR}`);
      } else {
        lines.push(`        ${u.name}.${vn} -> "{\\"tag\\":\${_jsonStr(${JSON.stringify(v.name)})}}"`);
      }
    }
    lines.push(
      "    }",
      `    private fun _decode_${u.name}(raw: Any?): ${u.name}? {`,
      "        val obj = raw as? Map<*, *> ?: return null",
      '        return when (obj["tag"] as? String) {',
    );
    for (const v of u.variants) {
      const vn = toNativePascal(v.name);
      if (v.fields.length) {
        const args = v.fields.map((f) => `${ktIdent(f.name)} = ${ktDecodeExpr(f.type, `obj[${JSON.stringify(f.name)}]`)}`).join(", ");
        lines.push(`            ${JSON.stringify(v.name)} -> ${u.name}.${vn}(${args})`);
      } else {
        lines.push(`            ${JSON.stringify(v.name)} -> ${u.name}.${vn}`);
      }
    }
    lines.push("            else -> null", "        }", "    }", "");
  }

  for (const r of spec.records) {
    lines.push(...emitKtRecordJsonHelpers(r));
  }

  for (const h of spec.helpers) {
    const locals = new Map(h.params.map((p) => [p.name, ktIdent(p.name)]));
    const paramsStr = h.params.map((p) => `${ktIdent(p.name)}: ${ktTypeStr(p.type)}`).join(", ");
    lines.push(`    fun ${ktIdent(h.name)}(${paramsStr}): ${ktTypeStr(h.result)} = ${translateNativeExpr(h.expr, spec, dialect, locals)}`, "");
  }

  if (spec.initialExpr) {
    lines.push(`    fun initial(): ${stateTy} = ${translateNativeExpr(spec.initialExpr, spec, dialect, new Map())}`, "");
  }

  const invChecks = formatRuleChecks(spec.invariants, ["state"], spec, dialect);
  lines.push(`    fun inv(state: ${stateTy}): Boolean = ${invChecks.length ? invChecks.join(" && ") : "true"}`, "");

  const stepInvChecks = formatRuleChecks(spec.stepInvariants, ["prev", "next"], spec, dialect);
  lines.push(`    fun stepInv(prev: ${stateTy}, next: ${stateTy}): Boolean = ${stepInvChecks.length ? stepInvChecks.join(" && ") : "true"}`, "");

  lines.push(`    fun enabled(state: ${stateTy}, event: ${eventTy}${senderDecl}): Boolean = when (event) {`);
  for (const t of spec.transitions) {
    const pattern = t.params.length ? `is ${eventTy}.${t.pascalName}` : `${eventTy}.${t.pascalName}`;
    if (t.guardExpr) {
      const locals = new Map<string, string>();
      locals.set(t.guardParams[0] ?? t.stateParam, "state");
      for (const p of t.params) locals.set(p.name, `event.${ktIdent(p.name)}`);
      if (t.hasSender) locals.set(SENDER, "by");
      lines.push(`        ${pattern} -> ${translateNativeExpr(t.guardExpr, spec, dialect, locals)}`);
    } else {
      lines.push(`        ${pattern} -> true`);
    }
  }
  if (!spec.transitions.length) lines.push(`        ${eventTy}.Noop -> false`);
  lines.push("    }", "");

  lines.push(
    `    fun step(state: ${stateTy}, event: ${eventTy}${senderDecl}): ${stepRetTy} {`,
    `        if (!enabled(state, event${senderCall})) return ${spec.hasOutput && spec.stepOutTypeName ? `${spec.stepOutTypeName}(state = state, out = emptyList())` : "state"}`,
    "        return when (event) {",
  );
  for (const t of spec.transitions) {
    const pattern = t.params.length ? `is ${eventTy}.${t.pascalName}` : `${eventTy}.${t.pascalName}`;
    if (t.bodyExpr) {
      const locals = new Map<string, string>([[t.stateParam, "state"]]);
      for (const p of t.params) locals.set(p.name, `event.${ktIdent(p.name)}`);
      if (t.hasSender) locals.set(SENDER, "by");
      lines.push(`            ${pattern} -> ${translateNativeExpr(t.bodyExpr, spec, dialect, locals)}`);
    } else {
      lines.push(`            ${pattern} -> ${spec.hasOutput && spec.stepOutTypeName ? `${spec.stepOutTypeName}(state = state, out = emptyList())` : "state"}`);
    }
  }
  if (!spec.transitions.length) {
    lines.push(`            ${eventTy}.Noop -> ${spec.hasOutput && spec.stepOutTypeName ? `${spec.stepOutTypeName}(state = state, out = emptyList())` : "state"}`);
  }
  lines.push("        }", "    }", "");

  const stateTypeNode: NativeType = spec.stateType ?? { kind: "named", name: stateTy, target: "record" };
  lines.push(
    `    fun encodeState(state: ${stateTy}): String = ${ktEncodeExpr(stateTypeNode, "state")}`,
    "",
    `    fun parseState(json: String): ${stateTy}? {`,
    "        val root = _JsonParser(json).parseRoot() ?: return null",
    `        val decoded = ${ktDecodeExpr(stateTypeNode, "root")}`,
    "        return if (inv(decoded)) decoded else null",
    "    }",
    "",
    ...(spec.senderType
      ? [
          `    fun parseSender(json: String): ${ktTypeStr(spec.senderType)}? {`,
          "        val root = _JsonParser(json).parseRoot() ?: return null",
          `        return ${ktDecodeExpr(spec.senderType, "root")}`,
          "    }",
          "",
        ]
      : []),
    ...emitKtEventEncDec(spec, eventTy),
    "}",
    "",
    `interface ${bridgeTy} {`,
    `    val state: ${stateTy}`,
    `    fun apply(event: ${eventTy}${senderDecl}): Result<${stateTy}>`,
    "}",
    "",
    `class Reference${bridgeTy}(initialState: ${stateTy}${spec.initialExpr ? ` = ${specTy}.initial()` : ""}) : ${bridgeTy} {`,
    `    private var _state: ${stateTy} = initialState`,
    `    override val state: ${stateTy} get() = _state`,
    `    override fun apply(event: ${eventTy}${senderDecl}): Result<${stateTy}> {`,
    `        if (!${specTy}.enabled(_state, event${senderCall})) return Result.failure(${errorTy}.Rejected)`,
    `        val next = ${specTy}.step(_state, event${senderCall})`,
    spec.hasOutput ? "        _state = next.state" : "        _state = next",
    "        return Result.success(_state)",
    "    }",
    "}",
    "",
  );

  const testLines: string[] = [
    `// GENERATED from ${spec.source}; do not edit.`,
    "package vibestack.gen",
    "",
    `class ${spec.pascalName}Test {`,
    "    fun runAll() {",
    ...(spec.initialExpr
      ? [
          `        val initState = ${specTy}.initial()`,
          `        check(${specTy}.inv(initState)) { "initial state violated inv" }`,
          `        val encoded = ${specTy}.encodeState(initState)`,
          `        val decoded = ${specTy}.parseState(encoded)`,
          `        check(decoded == initState) { "state JSON roundtrip failed" }`,
          `        val bridge = Reference${bridgeTy}()`,
          `        check(bridge.state == initState) { "bridge initial mismatch" }`,
        ]
      : ["        check(true)"]),
    "    }",
    "}",
    "",
  ];

  const bridgePath = `${spec.pascalName}Bridge.kt`;
  const testPath = `test/${spec.pascalName}Test.kt`;
  const bridgeContent = lines.join("\n");
  const testContent = testLines.join("\n");
  return {
    bridgePath,
    bridgeContent,
    testPath,
    testContent,
    files: [
      { path: bridgePath, content: bridgeContent },
      { path: testPath, content: testContent },
    ],
  };
}

export function emitKotlinOwner(ctx: EmitContext): EmitResult {
  return { files: selectEmittableNativeModels(ctx).flatMap(({ model }) => emitKotlinModule(model.ir).files) };
}

const KOTLIN_EXTENSIONS = [".kt", ".kts"] as const;
const KOTLIN_MANIFESTS = ["build.gradle.kts", "build.gradle", "settings.gradle.kts", "settings.gradle"] as const;
const KOTLIN_LOCKFILES = ["gradle.lockfile"] as const;
const KOTLIN_IGNORE_DIRS = [".gradle", "build"] as const;
const KOTLIN_SKIP_DIRS = new Set([".gradle", "build", ".git", "node_modules", ".spec-cache", ".turbo"]);

const isKotlinFile = (name: string): boolean =>
  name.endsWith(".kt")
  || name.endsWith(".kts")
  || name === "build.gradle"
  || name === "settings.gradle"
  || name === "gradle.lockfile";

function collectKotlinFiles(dir: string): string[] {
  return collectOwnerFiles(dir, KOTLIN_SKIP_DIRS, isKotlinFile);
}

function findGradleExecutable(ownerDir: string): string | undefined {
  const wrapper = path.join(ownerDir, process.platform === "win32" ? "gradlew.bat" : "gradlew");
  if (fs.existsSync(wrapper)) {
    try {
      fs.accessSync(wrapper, fs.constants.X_OK);
      return wrapper;
    } catch {
      // fall through to global gradle
    }
  }
  return findBinaryIn("gradle");
}

function kotlinFastStamps(root: string, ownerDir: string, clock?: { maxCtimeMs: number }): readonly [string, string][] {
  return computeOwnerFastStamps(
    root,
    collectKotlinFiles(ownerDir),
    clock,
    [
      { name: "gradle", path: findGradleExecutable(ownerDir) },
      { name: "kotlinc", path: findBinaryIn("kotlinc") },
      { name: "java", path: findBinaryIn("java") },
    ],
  );
}

function kotlinInputFingerprint(ownerDir: string, kind: "types" | "tests" | "driver", mode: TestProfile): string | undefined {
  return computeOwnerFingerprint(ownerDir, collectKotlinFiles(ownerDir), "kotlin-v1", kind, mode);
}

async function fingerprintKotlin(ownerDir: string): Promise<TargetFingerprint> {
  const cwd = fs.existsSync(ownerDir) ? ownerDir : process.cwd();
  const gradleExe = findGradleExecutable(ownerDir);
  const [gradleVer, kotlincVer, javaVer] = await Promise.all([
    probeToolVersion(gradleExe, ["--version"], cwd),
    probeToolVersion(findBinaryIn("kotlinc"), ["-version"], cwd),
    probeToolVersion(findBinaryIn("java"), ["-version"], cwd),
  ]);
  const extra: Record<string, string> = {};
  if (kotlincVer) extra.kotlinc = kotlincVer;
  if (javaVer) extra.java = javaVer;
  for (const m of [...KOTLIN_MANIFESTS, ...KOTLIN_LOCKFILES]) {
    const full = path.join(ownerDir, m);
    if (fs.existsSync(full)) extra[m] = fileDigestIfExists(full);
  }
  return { id: "kotlin", version: kotlincVer ?? gradleVer ?? "unknown", extra };
}

function ensureKotlinSerializableStub(root: string): string {
  const stubFile = path.join(cacheDirectory(root), "kotlin-stubs", "Serializable.kt");
  const content = "package kotlinx.serialization\n@Target(AnnotationTarget.CLASS)\nannotation class Serializable\n";
  if (!fs.existsSync(stubFile)) writeWhole(stubFile, content);
  return stubFile;
}

async function typecheckKotlinOwner(req: TypecheckRequest): Promise<StageOutcome | undefined> {
  const hasGradleManifest = KOTLIN_MANIFESTS.some((m) => fs.existsSync(path.join(req.ownerDir, m)));
  const genDir = path.join(req.ownerDir, "gen");
  const bridgeFiles = fs.existsSync(genDir)
    ? fs.readdirSync(genDir).filter((f) => f.endsWith("Bridge.kt")).sort().map((f) => path.join(genDir, f))
    : [];
  if (!hasGradleManifest && !bridgeFiles.length) return undefined;

  const gradleExe = hasGradleManifest ? findGradleExecutable(req.ownerDir) : undefined;
  const kotlincExe = findBinaryIn("kotlinc");
  if (!gradleExe && !kotlincExe) {
    return nativeMissingToolOutcome("Kotlin", "Install Gradle/kotlinc or add an executable ./gradlew wrapper.");
  }

  const fp = await fingerprintKotlin(req.ownerDir);
  const inputs = kotlinInputFingerprint(req.ownerDir, "types", "normal");
  const kept = inputs
    ? await entry(req.root, "types", req.dirPrefix, { format: "kotlin-types-v1", fp: JSON.stringify(fp), inputs })
    : undefined;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { ok: true, summary: "Kotlin targets pass typecheck (cached)", detail: "", cacheable: true };
  }

  if (gradleExe) {
    const res = await runNativeExecOutcome({
      exe: gradleExe,
      args: ["compileKotlin"],
      cwd: req.ownerDir,
      okSummary: "",
      failSummary: "Kotlin project failed `compileKotlin`",
      signal: req.memory.actionSignal,
    });
    if (!res.ok) return res;
  } else if (kotlincExe && bridgeFiles.length) {
    const stubFile = ensureKotlinSerializableStub(req.root);
    const outJar = path.join(cacheDirectory(req.root), `kotlin-types-${digest(req.ownerDir).slice(0, 8)}.jar`);
    fs.mkdirSync(path.dirname(outJar), { recursive: true });
    const res = await runNativeExecOutcome({
      exe: kotlincExe,
      args: [stubFile, ...bridgeFiles, "-d", outJar],
      cwd: req.ownerDir,
      okSummary: "",
      failSummary: "Kotlin typecheck failed via kotlinc",
      signal: req.memory.actionSignal,
    });
    if (!res.ok) return res;
  }

  if (kept) store(req.memory, kept, true);
  return { ok: true, summary: "Kotlin targets pass typecheck", detail: "", cacheable: true };
}

function buildKotlinReplayMain(spec: NativeModuleSpec): string {
  const specTy = `${spec.pascalName}Spec`;
  const senderLines = spec.senderType
    ? `                val by = ${specTy}.parseSender(replayJson((evObj as Map<*, *>)["by"])) ?: error("step $idx: invalid sender")\n`
    : "";
  const byCall = spec.senderType ? ", by" : "";
  const nextState = spec.hasOutput ? "nextRes.state" : "nextRes";
  return String.raw`package vibestack.gen

import java.io.File

private class ReplayJsonParser(private val src: String) {
    private var pos = 0
    private fun skipWs() { while (pos < src.length && src[pos].isWhitespace()) pos++ }
    fun parseRoot(): Any? { skipWs(); val v = parseVal(); skipWs(); return if (pos == src.length) v else null }
    private fun parseVal(): Any? {
        skipWs()
        if (pos >= src.length) return null
        return when (src[pos]) {
            '{' -> parseObj()
            '[' -> parseArr()
            '"' -> parseStr()
            't' -> if (src.startsWith("true", pos)) { pos += 4; true } else null
            'f' -> if (src.startsWith("false", pos)) { pos += 5; false } else null
            'n' -> if (src.startsWith("null", pos)) { pos += 4; null } else null
            else -> parseNum()
        }
    }
    private fun parseStr(): String? {
        if (pos >= src.length || src[pos] != '"') return null
        pos++
        val sb = StringBuilder()
        while (pos < src.length) {
            val c = src[pos++]
            if (c == '"') return sb.toString()
            if (c == '\\' && pos < src.length) {
                when (val esc = src[pos++]) {
                    '"', '\\', '/' -> sb.append(esc)
                    'n' -> sb.append('\n')
                    'r' -> sb.append('\r')
                    't' -> sb.append('\t')
                    'b' -> sb.append('\b')
                    'u' -> {
                        if (pos + 4 > src.length) return null
                        val code = src.substring(pos, pos + 4).toIntOrNull(16) ?: return null
                        pos += 4
                        sb.append(code.toChar())
                    }
                    else -> return null
                }
            } else sb.append(c)
        }
        return null
    }
    private fun parseNum(): Number? {
        val start = pos
        if (pos < src.length && src[pos] == '-') pos++
        while (pos < src.length && (src[pos].isDigit() || src[pos] in ".eE+-")) pos++
        if (pos == start) return null
        val raw = src.substring(start, pos)
        return raw.toLongOrNull() ?: raw.toDoubleOrNull()
    }
    private fun parseArr(): List<Any?>? {
        pos++
        val out = mutableListOf<Any?>()
        skipWs()
        if (pos < src.length && src[pos] == ']') { pos++; return out }
        while (pos < src.length) {
            out.add(parseVal())
            skipWs()
            if (pos < src.length && src[pos] == ',') { pos++; continue }
            if (pos < src.length && src[pos] == ']') { pos++; return out }
            return null
        }
        return null
    }
    private fun parseObj(): Map<String, Any?>? {
        pos++
        val out = LinkedHashMap<String, Any?>()
        skipWs()
        if (pos < src.length && src[pos] == '}') { pos++; return out }
        while (pos < src.length) {
            skipWs()
            val k = parseStr() ?: return null
            skipWs()
            if (pos >= src.length || src[pos] != ':') return null
            pos++
            out[k] = parseVal()
            skipWs()
            if (pos < src.length && src[pos] == ',') { pos++; continue }
            if (pos < src.length && src[pos] == '}') { pos++; return out }
            return null
        }
        return null
    }
}

private fun replayJsonString(s: String): String {
    val sb = StringBuilder("\"")
    for (ch in s) {
        when (ch) {
            '\\' -> sb.append("\\\\")
            '"' -> sb.append("\\\"")
            '\n' -> sb.append("\\n")
            '\r' -> sb.append("\\r")
            '\t' -> sb.append("\\t")
            else -> if (ch < ' ') sb.append("\\u%04x".format(ch.code)) else sb.append(ch)
        }
    }
    sb.append('"')
    return sb.toString()
}

private fun replayJson(value: Any?): String = when (value) {
    null -> "null"
    is Boolean -> value.toString()
    is Double -> if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
    is Number -> value.toString()
    is String -> replayJsonString(value)
    is List<*> -> value.joinToString(",", "[", "]") { replayJson(it) }
    is Map<*, *> -> value.entries.joinToString(",", "{", "}") { replayJsonString(it.key.toString()) + ":" + replayJson(it.value) }
    else -> error("unsupported trace value: $value")
}

fun main() {
    val tracePath = System.getenv("VIBESTACK_REPLAY_TRACES") ?: error("missing VIBESTACK_REPLAY_TRACES")
    val wireRoundtrip = System.getenv("VIBESTACK_WIRE_ROUNDTRIP") == "1"
    val lines = File(tracePath).readLines().filter { it.isNotBlank() }
    for ((lineNo, line) in lines.withIndex()) {
        val root = ReplayJsonParser(line).parseRoot() as? Map<*, *> ?: error("line ${"$"}{lineNo + 1}: invalid trace JSON")
        val trace = root["trace"] as? List<*> ?: error("line ${"$"}{lineNo + 1}: invalid trace JSON")
        var current = ${specTy}.initial()
        check(${specTy}.inv(current)) { "initial state violates inv" }
        for ((idx, rawStep) in trace.withIndex()) {
            val stepObj = rawStep as? Map<*, *> ?: error("step $idx: invalid step")
            val evObj = stepObj["event"]
            if (evObj != null) {
                val ev = ${specTy}.parseEvent(replayJson(evObj)) ?: error("step $idx: parseEvent failed")
                if (wireRoundtrip) {
                    val enc = ${specTy}.encodeEvent(ev)
                    check(${specTy}.parseEvent(enc) == ev) { "step $idx: event wire roundtrip mismatch" }
                }
${senderLines}                check(${specTy}.enabled(current, ev${byCall})) { "step $idx: Kotlin enabled() returned false" }
                val before = current
                val nextRes = ${specTy}.step(current, ev${byCall})
                current = ${nextState}
                check(${specTy}.inv(current)) { "step $idx: inv violated" }
                check(${specTy}.stepInv(before, current)) { "step $idx: stepInv violated" }
            }
            val stObj = stepObj["state"]
            if (stObj != null) {
                val expected = ${specTy}.parseState(replayJson(stObj)) ?: error("step $idx: parseState failed")
                check(current == expected) { "step $idx: state mismatch Kotlin=$current vs Quint=$expected" }
                if (wireRoundtrip) {
                    val enc = ${specTy}.encodeState(current)
                    check(${specTy}.parseState(enc) == current) { "step $idx: state wire roundtrip mismatch" }
                }
            }
        }
    }
}
`;
}
async function replayKotlinOwner(req: ReplayRequest): Promise<StageOutcome> {
  const kotlincExe = findBinaryIn("kotlinc");
  const javaExe = findBinaryIn("java");
  if (!kotlincExe || !javaExe) {
    return nativeMissingToolOutcome("Kotlin", "Install kotlinc and Java (JDK 17+) to run Kotlin trace replay.");
  }

  const prep = await prepareNativeReplayContext({
    req,
    langLabel: "Kotlin",
    cacheTag: "kotlin-replay",
    bridgeExt: "kt",
    fingerprint: fingerprintKotlin,
  });
  if ("immediate" in prep) return prep.immediate;

  const mainPath = path.join(prep.workDir, "ReplayMain.kt");
  const jarPath = path.join(prep.workDir, "replay.jar");
  const stubFile = ensureKotlinSerializableStub(req.root);
  writeWhole(mainPath, buildKotlinReplayMain(prep.spec));

  const comp = await runNativeExecOutcome({
    exe: kotlincExe,
    args: [stubFile, prep.bridgeFile, mainPath, "-include-runtime", "-d", jarPath],
    cwd: prep.workDir,
    okSummary: "",
    failSummary: `Kotlin replay harness failed to compile for ${req.spec.name}`,
    signal: req.memory.actionSignal,
  });
  if (!comp.ok) return comp;

  return executeNativeReplayBinary({
    req,
    exe: javaExe,
    args: ["-jar", jarPath],
    cwd: prep.workDir,
    tracePath: prep.tracePath,
    okSummary: prep.okSummary,
    failSummary: `generated Kotlin disagreed with Quint on ${req.spec.name}`,
    kept: prep.kept,
  });
}

async function testKotlinOwner(req: TestRequest): Promise<StageOutcome | undefined> {
  if (req.owner.testCommand) return runOwnerCustomTestCommand(req, "Kotlin");
  const hasGradleManifest = KOTLIN_MANIFESTS.some((m) => fs.existsSync(path.join(req.ownerDir, m)));
  const genTestsDir = path.join(req.ownerDir, "gen", "test");
  const genTests = fs.existsSync(genTestsDir)
    ? fs.readdirSync(genTestsDir).filter((f) => f.endsWith("Test.kt")).sort()
    : [];
  if (!hasGradleManifest && !genTests.length) return undefined;

  const gradleExe = hasGradleManifest ? findGradleExecutable(req.ownerDir) : undefined;
  const kotlincExe = findBinaryIn("kotlinc");
  const javaExe = findBinaryIn("java");
  if (!gradleExe && (!kotlincExe || !javaExe)) {
    return nativeMissingToolOutcome("Kotlin", "Install Gradle or kotlinc + JDK, or set owner testCommand.");
  }

  const fp = await fingerprintKotlin(req.ownerDir);
  const inputs = kotlinInputFingerprint(req.ownerDir, "tests", req.mode);
  const kept = !req.fresh && inputs
    ? await entry(req.root, "tests", req.dirPrefix, { format: "kotlin-tests-v1", fp: JSON.stringify(fp), inputs, mode: req.mode })
    : undefined;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { ok: true, summary: "Kotlin tests pass (cached)", detail: "", cacheable: true };
  }

  if (gradleExe) {
    const res = await runNativeExecOutcome({
      exe: gradleExe,
      args: ["test"],
      cwd: req.ownerDir,
      okSummary: "Kotlin Gradle tests pass",
      failSummary: "Kotlin Gradle tests failed",
      signal: req.memory.actionSignal,
    });
    if (res.ok && kept) store(req.memory, kept, true);
    return res;
  }

  if (kotlincExe && javaExe && genTests.length) {
    const stubFile = ensureKotlinSerializableStub(req.root);
    const workDir = path.join(cacheDirectory(req.root), `kotlin-selftests-${digest(req.ownerDir).slice(0, 8)}`);
    fs.mkdirSync(workDir, { recursive: true });
    for (const testFile of genTests) {
      const base = testFile.replace(/Test\.kt$/, "");
      const bridgeFile = path.join(req.ownerDir, "gen", `${base}Bridge.kt`);
      if (!fs.existsSync(bridgeFile)) continue;
      const runnerFile = path.join(workDir, `Run_${base}.kt`);
      const jarFile = path.join(workDir, `run_${base}.jar`);
      writeWhole(runnerFile, `package vibestack.gen\nfun main() { ${base}Test().runAll() }\n`);
      const comp = await runNativeExecOutcome({
        exe: kotlincExe,
        args: [stubFile, bridgeFile, path.join(genTestsDir, testFile), runnerFile, "-include-runtime", "-d", jarFile],
        cwd: workDir,
        okSummary: "",
        failSummary: `Kotlin self-test compilation failed (${testFile})`,
        signal: req.memory.actionSignal,
      });
      if (!comp.ok) return comp;
      const run = await runNativeExecOutcome({
        exe: javaExe,
        args: ["-jar", jarFile],
        cwd: workDir,
        okSummary: "",
        failSummary: `Kotlin self-tests failed (${testFile})`,
        signal: req.memory.actionSignal,
      });
      if (!run.ok) return run;
    }
    if (kept) store(req.memory, kept, true);
    return { ok: true, summary: "Kotlin self-tests pass", detail: "", cacheable: true };
  }

  return nativeMissingToolOutcome("Kotlin", "Install Gradle or kotlinc + JDK, or set owner testCommand.");
}

export const kotlinTarget: TargetBackend = {
  id: "kotlin",
  label: "Kotlin",
  mode: "native-core",
  extensions: KOTLIN_EXTENSIONS,
  manifestFiles: KOTLIN_MANIFESTS,
  lockFiles: KOTLIN_LOCKFILES,
  ignoreDirs: KOTLIN_IGNORE_DIRS,
  emitOwner: emitKotlinOwner,
  replay: replayKotlinOwner,
  typecheck: typecheckKotlinOwner,
  runTests: testKotlinOwner,
  fingerprint: fingerprintKotlin,
  fastStamps: kotlinFastStamps,
  inputFingerprint: kotlinInputFingerprint,
  isTestFile(relPosixPath: string): boolean {
    return /(?:^|\/)test\/.*\.kt$/.test(relPosixPath) || /Test\.kt$/.test(relPosixPath);
  },
};
