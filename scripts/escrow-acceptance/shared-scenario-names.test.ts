import { expect, test } from "bun:test";
import { runScenarios, type Evidence } from "./shared";

const evidence = () => ({ scenarios: {} }) as unknown as Evidence;

test("a repeated scenario name is refused before any scenario runs", async () => {
  const run = evidence();
  let ran = 0;
  let finalized = 0;
  const scenario = async () => {
    ran += 1;
  };
  await expect(
    runScenarios(
      run,
      async () => {},
      [
        [["alpha"], scenario],
        [["alpha"], scenario],
      ],
      async () => {
        finalized += 1;
      },
    ),
  ).rejects.toThrow("Duplicate escrow acceptance scenario: alpha");
  expect(ran).toBe(0);
  expect(finalized).toBe(0);
});

test("distinct scenario names each run and pass", async () => {
  const run = evidence();
  const ran: string[] = [];
  await runScenarios(
    run,
    async () => {},
    [
      [
        ["alpha"],
        async () => {
          ran.push("alpha");
        },
      ],
      [
        ["beta"],
        async () => {
          ran.push("beta");
        },
      ],
    ],
    async () => {},
  );
  expect(ran).toEqual(["alpha", "beta"]);
  expect(run.scenarios?.alpha.status).toBe("passed");
  expect(run.scenarios?.beta.status).toBe("passed");
});
