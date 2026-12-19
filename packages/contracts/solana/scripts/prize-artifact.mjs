/** Puts the retained deployable slop-prize build from a trusted same-run artifact directory at
 * target/deploy/slop_prize.so, after checking it against its manifest, the checked-out source and
 * the ELF header of an sBPFv3 program, and refuses a build with any cargo feature or carrying the
 * rehearsal build's marker. The same checks scripts/prepare-test-program.mjs makes for
 * the escrow and submission deposit programs; that file is hash-pinned, so it cannot name a third.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const COMMAND =
  "cargo build-sbf --manifest-path programs/slop-prize/Cargo.toml --arch v3 --tools-version v1.57 -- --locked";

const REHEARSAL_MARKER = "slop-prize rehearsal build";
const directory = process.argv[2];
if (!directory)
  throw new Error("Usage: node scripts/prize-artifact.mjs /trusted/artifact-directory");
const manifest = JSON.parse(
  readFileSync(join(directory, "slop-prize.manifest.json"), "utf8"),
);
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();
execFileSync("git", ["diff", "--quiet", "HEAD", "--", "."]);
const image = process.env.SLOP_SOLANA_BUILD_IMAGE ?? "";
const run = process.env.GITHUB_RUN_ID;
const attempt =
  process.env.SLOP_SOLANA_ARTIFACT_ATTEMPT ?? process.env.GITHUB_RUN_ATTEMPT;
if (
  !/^solanafoundation\/solana-verifiable-build@sha256:[a-f0-9]{64}$/u.test(image) ||
  manifest.schemaVersion !== 2 ||
  manifest.sourceCommit !== git("rev-parse", "HEAD") ||
  manifest.solanaSourceTree !== git("rev-parse", "HEAD:packages/contracts/solana") ||
  manifest.buildImage !== image ||
  manifest.platform !== "linux/amd64" ||
  manifest.sbpfArch !== "v3" ||
  manifest.platformTools !== "v1.57" ||
  manifest.command !== COMMAND ||
  manifest.file !== "slop_prize.so" ||
  !Array.isArray(manifest.cargoFeatures) ||
  manifest.cargoFeatures.length !== 0 ||
  !/^[a-f0-9]{64}$/u.test(manifest.sha256 ?? "") ||
  (run !== undefined && manifest.workflowRun !== run) ||
  (attempt !== undefined && manifest.workflowAttempt !== attempt)
)
  throw new Error("The slop-prize artifact does not match the checked source and build run");
const bytes = readFileSync(join(directory, manifest.file));
if (
  bytes.length !== manifest.sizeBytes ||
  createHash("sha256").update(bytes).digest("hex") !== manifest.sha256 ||
  !bytes.subarray(0, 6).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1])) ||
  bytes.readUInt16LE(18) !== 247 ||
  bytes.readUInt32LE(48) !== 3 ||
  bytes.includes(REHEARSAL_MARKER)
)
  throw new Error("The slop-prize artifact bytes fail verification");
const programRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(programRoot, "target/deploy");
mkdirSync(output, { recursive: true });
// A symlinked target/deploy must not redirect the verified program outside
// the Solana workspace, and the staging name must not be one a planted
// symlink can already occupy: prepare-test-program.mjs checks both.
const rest = relative(realpathSync(programRoot), realpathSync(output));
if (rest === "" || rest.startsWith("..") || isAbsolute(rest))
  throw new Error("The slop-prize output escapes the program workspace");
const temporary = join(output, `.slop_prize-${randomUUID()}.tmp`);
try {
  writeFileSync(temporary, bytes, { flag: "wx", mode: 0o644 });
  renameSync(temporary, join(output, "slop_prize.so"));
} finally {
  try {
    unlinkSync(temporary);
  } catch {
    // The rename consumed the staging file.
  }
}
console.log(JSON.stringify({ sha256: manifest.sha256, sizeBytes: bytes.length }));
