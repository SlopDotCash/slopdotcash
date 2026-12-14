// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { projectImageValid } from "../src/projects/owner/definition.ts";

const webp = Buffer.from("RIFF\x04\x00\x00\x00WEBP", "binary").toString("base64");
const jpeg = Buffer.from("\xff\xd8\xff\xe0\xff\xd9", "binary").toString("base64");
const citation = 'spec/backend/projects.md, "Owner revisions publish at once against the expected revision"';

describe("projectImageValid", () => {
  it(`reads the data URL scheme, media type and base64 marker in any letter case (${citation})`, () => {
    expect({
      plain: projectImageValid(`data:image/webp;base64,${webp}`),
      upper: projectImageValid(`DATA:IMAGE/WEBP;BASE64,${webp}`),
      mixedJpeg: projectImageValid(`Data:Image/Jpeg;Base64,${jpeg}`),
      mismatched: projectImageValid(`DATA:IMAGE/WEBP;BASE64,${jpeg}`),
      png: projectImageValid(`data:image/png;base64,${webp}`),
      notBase64: projectImageValid(`data:image/webp,${webp}`),
    }).toEqual({ plain: true, upper: true, mixedJpeg: true, mismatched: false, png: false, notBase64: false });
  });
});
