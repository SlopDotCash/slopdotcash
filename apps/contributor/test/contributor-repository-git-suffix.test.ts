// spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"
import { assert, describe, it } from "@effect/vitest"
import { isRepositoryId } from "../src/render/fields.ts"

const citation = `spec/contributor/rendering.md, "A template that carries project.json or lacks SKILL.md, or a manifest that fails the field checks, refuses"`

describe("isRepositoryId", () => {
  it(`names a repository without its clone suffix (${citation})`, () => {
    assert.deepStrictEqual([isRepositoryId("owner/repo.git"), isRepositoryId("owner/repo.GIT"), isRepositoryId("owner/.git"), isRepositoryId("owner/repo"), isRepositoryId("owner/git.repo")], [false, false, false, true, true])
  })
})
