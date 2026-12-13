import { describe, expect, it } from "vitest";
import { workerOptions } from "../src/testing.ts";

describe("workerOptions mail worker names", () => {
  it("refuses a mail worker named like another worker or another mail worker instead of registering two workers under one name", () => {
    const sink = () => undefined;
    const extra = (name: string, email?: Record<string, typeof sink>) => ({ name, module: "export default {};", ...(email === undefined ? {} : { email }) });
    expect(() => workerOptions({ module: "export default {};", email: { SEND: sink }, workers: { SVC: extra("mail-worker-SEND") } }, [])).toThrow("mail worker name mail-worker-SEND is already used");
    expect(() => workerOptions({ module: "export default {};", workers: { A: extra("api", { SEND: sink }), B: extra("mail-api-SEND") } }, [])).toThrow("mail worker name mail-api-SEND is already used");
    expect(() => workerOptions({ module: "export default {};", email: { "a-b": sink }, workers: { SVC: extra("worker-a", { b: sink }) } }, [])).toThrow("mail worker name mail-worker-a-b is already used");
    expect(workerOptions({ module: "export default {};", email: { SEND: true }, workers: { SVC: extra("mail-worker-SEND") } }, []).workers).toHaveLength(3);
    expect(workerOptions({ module: "export default {};", email: { SEND: sink }, workers: { SVC: extra("api", { SEND: sink }) } }, []).workers).toHaveLength(5);
  });
});
