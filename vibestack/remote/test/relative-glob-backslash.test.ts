import { describe, expect, it } from "vitest";
import { parseRemoteProject } from "../project.ts";
describe("parseRemoteProject relative globs", () => {
  it("normalizes Windows-authored relative globs", () => {
    expect(parseRemoteProject({ include: ["src\\**\\*.ts"] }, "project", "strict").include).toEqual(["src/**/*.ts"]);
  });
  it("refuses escaping and drive-absolute globs", () => {
    expect(() => parseRemoteProject({ include: ["..\\secret"] }, "project", "strict")).toThrow();
    expect(() => parseRemoteProject({ outputs: ["C:\\secret"] }, "project", "strict")).toThrow();
    expect(() => parseRemoteProject({ outputs: ["C:/secret"] }, "project", "strict")).toThrow();
    expect(parseRemoteProject({ include: ["**/.env"] }, "project", "strict").include).toEqual(["**/.env"]);
  });
});
