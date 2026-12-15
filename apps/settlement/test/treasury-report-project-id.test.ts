// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry, reportProjects } from "../src/kernels/treasuryReport.ts";
const citation = 'spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"';
function registryWith(projectId: string) { return { schemaVersion: "1", firstMonth: "2027-01", treasury: [], teamWallets: [], pools: [{ projectId, team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [] }] }; }
describe("treasury report project ids", () => {
  it(`refuses a pool whose project id is not a canonical project id (${citation})`, () => { for (const projectId of ["demo-", "a".repeat(44), "-demo"]) { assert.throws(() => parseTreasuryRegistry(registryWith(projectId)), /is not a project id/); } });
  it(`accepts canonical project ids up to the registry limit (${citation})`, () => { for (const projectId of ["demo", "a", "a".repeat(43)]) { assert.strictEqual(parseTreasuryRegistry(registryWith(projectId)).pools[0]?.project, projectId); } });
  it(`reads deposits only for canonical funded project ids (${citation})`, () => { const registry = parseTreasuryRegistry(registryWith("demo")); const projects = reportProjects(registry, { schema: "slop-pool-funding-v1", projects: [{ projectId: "demo-" }, { projectId: "a".repeat(44) }, { projectId: "alpha" }] }); assert.deepStrictEqual(projects, ["alpha", "demo"]); });
});
