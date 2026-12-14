// spec: spec/contributor/publication.md, "Protocol documents are generated from their one maintained source and historical protocol links stay immutable"
import { describe, expect, it } from "vitest";
import { documentSection } from "../src/site/protocol.vibe";

describe("documentSection", () => {
  it("reads a section from an LF source", () => {
    expect(documentSection("# Title\n\n## Contract\n\nBody.\n\n## Next\n\nLater.\n", "## Contract")).toBe("Body.");
  });

  it("reads the same section from a CRLF source", () => {
    expect(documentSection("# Title\r\n\r\n## Contract\r\n\r\nBody.\r\n\r\n## Next\r\n\r\nLater.\r\n", "## Contract")).toBe("Body.");
    expect(documentSection("## Contract\r\n\r\nBody.", "## Contract")).toBe("Body.");
  });
});
