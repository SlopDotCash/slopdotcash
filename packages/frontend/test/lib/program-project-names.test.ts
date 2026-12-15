// spec/security/program.md, "Receipt terms come only from the open published revision"
import { expect, it } from "vitest";
import { programProjectOf } from "../../src/screens/security/program/terms.schema.ts";

const project = (id: unknown, slug: unknown, name: unknown) => ({ id, slug, name });

it("reads a security program project naming its id, slug and name", () => {
  expect(programProjectOf(project("acme-vault", "acme-vault", "Acme Vault"))).toBeDefined();
});

it("refuses a security program project with an unnamed or padded id, slug or name", () => {
  for (const bad of ["", " ", " acme-vault", "acme-vault "]) {
    expect(programProjectOf(project(bad, "acme-vault", "Acme Vault"))).toBeUndefined();
    expect(programProjectOf(project("acme-vault", bad, "Acme Vault"))).toBeUndefined();
  }
  for (const bad of ["", " ", " Acme Vault", "Acme Vault "]) {
    expect(programProjectOf(project("acme-vault", "acme-vault", bad))).toBeUndefined();
  }
});
