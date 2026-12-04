// spec/operations/escrowQualification.md, "Qualification requires launch, exact network and vault evidence, a reviewed plan, and current owner authorization"
import { describe, expect, it } from "vitest";
import { approvalKeys, reviewedRegistry, type Registry } from "../src/qualification/escrow/registry.ts";

const solanaAuthority = "EmMRRFhjZmr2SN5RdhV98WPnUhgJxKMoE1itSwUsU8tr";

const registry: Registry = {
  evm: [],
  solana: [
    {
      network: "Solana",
      program: "7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ",
      programSha256: "f250228d87493c024737de9dea4290ed0d28ed777eaddf17b874d493b77274a6",
      programLength: 731_040,
      authority: solanaAuthority,
    },
  ],
};

describe("approvalKeys Solana owner authority", () => {
  it("lists a reviewed Solana upgrade authority as an approval key", () => {
    expect(approvalKeys(registry).solana).toEqual([solanaAuthority]);
  });

  it("lists the reviewed registry Solana authority as an approval key", () => {
    expect(approvalKeys(reviewedRegistry).solana).toEqual([solanaAuthority]);
  });

  it("lists no Solana approval key for an empty Solana registry", () => {
    expect(approvalKeys({ evm: [], solana: [] }).solana).toEqual([]);
  });
});
