import { describe, expect, it } from "vitest";
import { workerOptions } from "../src/testing.ts";

describe("workerOptions extra worker names", () => {
  it("refuses an extra worker named like the main worker, the migrator, or another extra instead of registering two workers under one name", () => {
    const extra = (name: string) => ({ name, module: "export default {};" });
    expect(() => workerOptions({ module: "export default {};", workers: { SVC: extra("worker") } }, [])).toThrow("extra worker name worker is already used");
    expect(() => workerOptions({ module: "export default {};", workers: { SVC: extra("migrator") } }, [])).toThrow("extra worker name migrator is already used");
    expect(() => workerOptions({ module: "export default {};", workers: { A: extra("api"), B: extra("api") } }, [])).toThrow("extra worker name api is already used");
    expect(workerOptions({ module: "export default {};", workers: { A: extra("api"), B: extra("web") } }, []).workers).toHaveLength(4);
  });
});
