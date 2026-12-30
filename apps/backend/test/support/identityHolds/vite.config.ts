import { workerBuild } from "@repo/platform/vite";
import { defineConfig } from "vite";

export default defineConfig(workerBuild({ workers: { identityHolds: "test/support/identityHolds/worker.vibe" }, outDir: ".cache/identityHolds" }));
