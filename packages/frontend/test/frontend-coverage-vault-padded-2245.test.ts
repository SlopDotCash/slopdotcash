// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { projectCoverage } from "../src/screens/home/coverage.ts";

const pool = { monthlyPool: true, amount: [100] } as never;
const networkPays = (network: string) => network === "base";

describe("coverage vault recording spelling", () => {
  it("covers a padded vault the same as an ordinary one", () => {
    const ordinary = projectCoverage({ pool, deployments: [{ network: "base", vault: "0xabc" }], vaults: [{ network: "base", vault: "0xabc", freeBalance: 250n } as never], networkPays });
    const padded = projectCoverage({ pool, deployments: [{ network: " Base ", vault: " 0xABC " }], vaults: [{ network: "BASE", vault: "0Xabc", freeBalance: 250n } as never], networkPays });
    expect(padded).toEqual(ordinary);
    expect(padded).not.toEqual(projectCoverage({ pool, deployments: [{ network: "base", vault: "0xabc" }], vaults: [], networkPays }));
  });

  it("still covers nothing on a network that does not pay", () => {
    const unpaid = projectCoverage({ pool, deployments: [{ network: " Other ", vault: "0xabc" }], vaults: [{ network: "other", vault: "0xabc", freeBalance: 250n } as never], networkPays });
    expect(unpaid).toEqual(projectCoverage({ pool, deployments: [], vaults: [], networkPays }));
  });
});
