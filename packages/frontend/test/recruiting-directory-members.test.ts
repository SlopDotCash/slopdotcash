// spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"
import { describe, expect, it } from "vitest";
import { recruitingDirectoryValid } from "../src/reads/recruiting.vibe";
import type { RecruitingDirectory } from "../src/reads/recruiting.vibe";

function member(githubId: string, login: string): RecruitingDirectory["members"][number] {
  return { githubId, login, languages: ["TypeScript"], projects: ["alpha"], note: "Open to compiler roles", optedInAt: "2026-12-05T00:00:00.000Z" };
}

function directory(members: RecruitingDirectory["members"]): RecruitingDirectory {
  return { members, languages: ["TypeScript"], projects: ["alpha"] };
}

describe("recruiting directory", () => {
  it("lists each opted-in member once", () => {
    expect(recruitingDirectoryValid(directory([member("42", "alice"), member("43", "bob")]))).toBe(true);
    expect(recruitingDirectoryValid(directory([member("42", "alice"), member("42", "alice")]))).toBe(false);
  });

  it("reads a padded github id as the member it names", () => {
    expect(recruitingDirectoryValid(directory([member("42", "alice"), member("042", "alice")]))).toBe(false);
    expect(recruitingDirectoryValid(directory([member(" 42 ", "alice"), member("42", "alice")]))).toBe(false);
  });
});
