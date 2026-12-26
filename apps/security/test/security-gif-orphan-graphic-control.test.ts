// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 GIF89a assembled from the given blocks. The GIF89a grammar allows at
// most one graphic control extension before the graphic rendering block
// (image or plain text) it controls; a comment or application extension may
// sit between them (sections 12 and 23(d)), but a second graphic control
// extension, or one still pending at the trailer, controls nothing.
const head = [...[..."GIF89a"].map((char) => char.charCodeAt(0)), 1, 0, 1, 0, 0, 0, 0];
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44, 0x01, 0x00];
const graphicControl = [0x21, 0xf9, 0x04, 0x00, 0, 0, 0, 0x00];
const comment = [0x21, 0xfe, 0x01, 0x41, 0x00];
const application = [0x21, 0xff, 0x0b, ...[..."NETSCAPE2.0"].map((char) => char.charCodeAt(0)), 0x03, 0x01, 0, 0, 0x00];
const plainText = [0x21, 0x01, 0x0c, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 0x01, 0x41, 0x00];
const gif = (...blocks: Array<Array<number>>): Uint8Array => new Uint8Array([...head, ...blocks.flat(), 0x3b]);

describe('scanner GIF orphan graphic control extension (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when each graphic control extension controls a graphic", () => {
    expect(wellFormedImage("a.gif", gif(image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, plainText))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, image, graphicControl, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(comment, graphicControl, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, graphicControl, image))).toBeNull();
    expect(wellFormedImage("a.gif", gif(graphicControl, comment, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, application, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, comment, plainText))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, application, comment, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(graphicControl, comment, graphicControl, image))).toBeNull();
    expect(wellFormedImage("a.gif", gif(graphicControl, application, graphicControl, image))).toBeNull();
    expect(wellFormedImage("a.gif", gif(graphicControl, comment))).toBeNull();
    expect(wellFormedImage("a.gif", gif(graphicControl, application))).toBeNull();
    expect(wellFormedImage("a.gif", gif(image, graphicControl))).toBeNull();
    expect(wellFormedImage("a.gif", gif(graphicControl))).toBeNull();
  });
});
