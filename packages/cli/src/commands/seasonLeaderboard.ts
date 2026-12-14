// spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"
import { maxSnapshotBytes, readLeaderboardParts } from "@repo/points/kernels/leaderboardParts";
import { readBytes } from "./publicRead.ts";

export async function readSeasonLeaderboard(origin: string, pathname: string): Promise<unknown> {
  const root = await readBytes(origin, pathname, maxSnapshotBytes);
  const bytes = await readLeaderboardParts(root, (path, partBytes) => readBytes(origin, path, partBytes));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
}
