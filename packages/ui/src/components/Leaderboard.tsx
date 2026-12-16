import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Identity } from "./Identity.tsx";
import { Table, TableBody, TableCell, TableHead, TableHeader, type TableProps, TableRow } from "./Table.tsx";

export interface LeaderboardRow {
  /** The standing as the caller ranked it; equal totals share a rank. */
  rank: number;
  actor: { login: string; href?: string; avatarUrl?: string };
  /** The Points total, already formatted. */
  points: string;
  /** One fact under the login. */
  detail?: ReactNode;
  /** The row's share of the reward, already formatted. */
  share?: string;
}

export type LeaderboardProps = Omit<TableProps, "children"> & {
  /** Standings in the order to show them. */
  rows: LeaderboardRow[];
  /** The column titles. */
  headings?: { rank: string; actor: string; points: string; share: string };
};

/**
 * Points standings. Ranks are shown as given, so equal totals read as equal ranks.
 */
export function rankText(rank: number): string {
  return Number.isSafeInteger(rank) && rank >= 1 ? String(rank) : "—";
}

export function Leaderboard({ rows, headings = { rank: "Rank", actor: "Contributor", points: "Points", share: "Share" }, ...props }: LeaderboardProps) {
  const shares = rows.some((row) => row.share !== undefined && row.share.trim() !== "");
  return (
    <Table {...props}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-12 text-sm font-semibold text-muted-foreground">{headings.rank}</TableHead>
          <TableHead className="min-w-44 text-sm font-semibold text-muted-foreground">{headings.actor}</TableHead>
          <TableHead className="text-right text-sm font-semibold text-muted-foreground">{headings.points}</TableHead>
          {shares && <TableHead className="text-right text-sm font-semibold text-muted-foreground">{headings.share}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.actor.login} className="text-prompt font-bold">
            <TableCell className={cn("py-4 font-extrabold whitespace-nowrap tabular-nums", row.rank === 1 && "text-primary")}>{rankText(row.rank)}</TableCell>
            <TableCell className="py-4">
              <Identity login={row.actor.login} href={row.actor.href} avatarUrl={row.actor.avatarUrl} detail={row.detail} />
            </TableCell>
            <TableCell className="py-4 text-right font-mono whitespace-nowrap tabular-nums">{row.points}</TableCell>
            {shares && <TableCell className="py-4 text-right font-mono whitespace-nowrap tabular-nums">{row.share}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
