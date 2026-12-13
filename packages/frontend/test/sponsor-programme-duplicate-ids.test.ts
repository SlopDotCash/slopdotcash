// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { sponsorProgrammeDetailIdsUnique, sponsorProgrammeIdsUnique } from "../src/reads/sponsorProgrammes.vibe";

describe("sponsor programme duplicate ids", () => {
  it("refuses a list naming one programme twice, and accepts distinct or empty lists", () => {
    expect(sponsorProgrammeIdsUnique({ programmes: [{ id: "p1" }, { id: "p1" }] } as never)).toBe(false);
    expect(sponsorProgrammeIdsUnique({ programmes: [{ id: "p1" }, { id: "p2" }] } as never)).toBe(true);
    expect(sponsorProgrammeIdsUnique({ programmes: [] } as never)).toBe(true);
  });

  it("refuses a detail repeating a receipt or intent id, and accepts distinct ids", () => {
    expect(sponsorProgrammeDetailIdsUnique({ receipts: [{ id: "r1" }, { id: "r1" }], intents: [{ id: "i1" }] } as never)).toBe(false);
    expect(sponsorProgrammeDetailIdsUnique({ receipts: [{ id: "r1" }], intents: [{ id: "i1" }, { id: "i1" }] } as never)).toBe(false);
    expect(sponsorProgrammeDetailIdsUnique({ receipts: [{ id: "r1" }, { id: "r2" }], intents: [{ id: "i1" }] } as never)).toBe(true);
    expect(sponsorProgrammeDetailIdsUnique({ receipts: [], intents: [] } as never)).toBe(true);
  });
});
