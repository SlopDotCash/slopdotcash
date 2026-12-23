import { workerBuild } from "@repo/platform/vite";
import { defineConfig } from "vite";

export default defineConfig(workerBuild({ workers: { cards: "src/workers/cards.vibe" }, programs: {} }));
