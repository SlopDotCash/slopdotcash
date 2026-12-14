// spec/operations/release.md, "Every required check binds the same source and built artifact"
// The resolve conditions each build actually loads with, kept dependency-free so the deployed
// scanner program can read the same lists without pulling in the Vite toolchain (src/vite.ts).
export const workerConditions: ReadonlyArray<string> = ["workerd", "worker", "import", "default"];
export const nodeConditions: ReadonlyArray<string> = ["node", "import", "default"];
