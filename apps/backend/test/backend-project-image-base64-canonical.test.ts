// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { assert, describe, it } from "@effect/vitest"
import { assertProjectImage } from "../src/projects/owner/definition.ts"

const citation = `spec/backend/projects.md, "Owner revisions publish at once against the expected revision"`

describe("assertProjectImage", () => {
  it(`stores a project image only in its canonical encoding (${citation})`, () => {
    const outcome = (value: string) => { try { assertProjectImage(value); return "accepted" } catch { return "refused" } }
    const webp = btoa("RIFF\x05\x00\x00\x00WEBPX")
    const jpeg = btoa("\xff\xd8\xff\xe0\x00\x10JFIF\x00\xff\xd9")
    assert.deepStrictEqual([outcome(`data:image/webp;base64,${webp}`), outcome(`data:image/webp;base64,${webp.replace(/=+$/u, "")}`), outcome(`data:image/jpeg;base64,${jpeg}`), outcome(`data:image/jpeg;base64,${jpeg.replace(/=+$/u, "")}`), outcome("data:image/png;base64,iVBORw0KGgo=")], ["accepted", "refused", "accepted", "refused", "refused"])
  })
})
