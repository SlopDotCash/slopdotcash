import { describe, expect, it } from "vitest";
import { referencedMedia } from "../src/blog/body.ts";

const image = "a".repeat(32);
const video = "b".repeat(32);

describe("referenced media", () => {
  it("keeps only media ids in the stored shape", () => {
    const fields = {
      coverMediaId: "not-a-media-id",
      body: [
        { kind: "image", mediaId: image, alt: "", caption: "" },
        { kind: "image", mediaId: "XYZ", alt: "", caption: "" },
        { kind: "video", mediaId: video, caption: "" },
        { kind: "video", mediaId: "c".repeat(31), caption: "" },
      ],
    } as never;
    expect(referencedMedia(fields)).toEqual({ images: [image], videos: [video] });
    expect(referencedMedia({ coverMediaId: image, body: [] } as never)).toEqual({ images: [image], videos: [] });
  });
});
