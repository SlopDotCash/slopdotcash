import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrationsDir } from "@repo/platform/testing/paths";
import { expect, it } from "vitest";

const repair = "0207_reviewed_legacy_project_revision_kinds.sql";
const stagingRepair = "0211_reviewed_staging_project_revision_kinds.sql";
const existingMigrations = ["0019_project_registry.sql", "0200_project_revision_kinds.sql", "0202_project_revision_kind_vault.sql"];
const otherDigest = "0".repeat(64);

it('Repairs only the reviewed missing revision kinds (spec/backend/projects.md, "A project is one row of immutable revisions and separate application records")', () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of existingMigrations) db.exec(readFileSync(join(migrationsDir, name), "utf8"));
    const add = db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, ?, ?, ?, 'legacy fixture', '2026-11-28T00:00:00.000Z')");
    const seed = (project: string, revision: number, previousDigest: string, digest: string) => {
      const manifest = JSON.stringify({ id: project });
      add.run(project, revision - 1, manifest, previousDigest);
      add.run(project, revision, manifest, digest);
    };

    seed("eliza", 6, "ce6605165f1cac6ad0e2842ea35f287e4e4b28c82b70c2479dd0b9ecf3377a4d", "05b53fd9a08371ea33babcab885f8b247706d0a23fa07f1e73ebeefdbfe4c742");
    seed("beam", 4, "fdf26d8eccec0d83d0c5020eab600fffa460738d82973e3600f7bc1ebb99f22a", "91e1d71e7de9776591216f0324537ca1ae57c320550519a731b8fcd7a9dbe772");
    seed("slopdotcash", 10, otherDigest, "7c6f2b38780882501e7c779973a4e842210ec6dff3cef8094f20c1bab11ac2f8");
    seed("toon-plugins", 12, "66d35f2e741d9ea638cc5c139540a4276dd4390b42b516d45f143ace8da6de9d", otherDigest);
    seed("unreviewed", 2, otherDigest, otherDigest);
    seed("thenetwork", 2, otherDigest, "6ab4a4d940b1c36c13977145e767f18ebe62d344d5035cc259c48c516d3e56f0");
    seed("delta-star", 3, "7f032c16c2df7e8c2972d7f932586d9805afca223fe21bdd1f75f879af06dfa3", "2a4aa9eb6e6e8a5a6dbdd76c47cc4dc39daa86cd209f5bf540aecb7ec9cf6a18");
    seed("slopdotcash", 5, "108ac134d68e0ba8d9bfa572b222b4f2104366da04c0dd76b898114ee91348cd", otherDigest);
    db.exec("INSERT INTO project_revision_kinds VALUES ('beam', 4, 'OwnerUpdate')");
    const history = db.prepare("SELECT * FROM project_revisions ORDER BY project_id, revision");
    const before = history.all();
    const kinds = db.prepare("SELECT project_id, revision, kind FROM project_revision_kinds ORDER BY project_id, revision");

    const migration = readFileSync(join(migrationsDir, repair), "utf8");
    db.exec(migration);
    db.exec(migration);

    expect(kinds.all()).toEqual([
      { project_id: "beam", revision: 4, kind: "OwnerUpdate" },
      { project_id: "eliza", revision: 6, kind: "OwnerUpdate" },
    ]);

    const stagingMigration = readFileSync(join(migrationsDir, stagingRepair), "utf8");
    db.exec(stagingMigration);
    db.exec(stagingMigration);

    expect(kinds.all()).toEqual([
      { project_id: "beam", revision: 4, kind: "OwnerUpdate" },
      { project_id: "delta-star", revision: 3, kind: "Activated" },
      { project_id: "eliza", revision: 6, kind: "OwnerUpdate" },
    ]);
    expect(history.all()).toEqual(before);
    expect(() => db.exec("UPDATE project_revision_kinds SET kind = 'Placement' WHERE project_id = 'eliza'")).toThrow(/immutable/u);
    expect(() => db.exec("DELETE FROM project_revision_kinds WHERE project_id = 'eliza'")).toThrow(/permanent/u);
  } finally {
    db.close();
  }
});
