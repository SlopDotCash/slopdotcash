/**
 * Reads a reviewed plan input JSON file for the Solana planners. The input is
 * written by hand from the deploy runbooks, so it may carry the UTF-8 byte
 * order mark several editors save by default; JSON.parse refuses that mark,
 * so one leading U+FEFF is stripped before parsing. A mark anywhere else in
 * the document is untouched, and malformed JSON still throws.
 */
import { readFileSync } from "node:fs";

export function readPlanInput(file) {
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}
