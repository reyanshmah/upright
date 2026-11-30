/**
 * Progress over time, built from the results saved on this phone
 * (lib/store.ts). Pure: no DOM. Refused or skipped runs carry no number and
 * are left out, so a chart never shows a bare value from a failed run.
 */
import type { ChairStandResult, TugResult } from "./contract";
import type { BalanceResult } from "./session";
import type { StoredRun } from "./store";
import { HISTORY } from "./signal/thresholds";

export type Trend = "better" | "same" | "worse";

export interface Point {
  /** ISO time the result was saved. */
  at: string;
  value: number;
}

export interface History {
  /** Seconds, lower is better. */
  tug: Point[];
  /** Stands (0 when arms were used, per the CDC form), higher is better. */
  chair: Point[];
  /** Highest position held (0-4), higher is better. */
  balance: Point[];
}

/** Highest stage held for the full time without moving the feet. */
export function balanceReached(r: BalanceResult): number {
  return Math.max(0, ...r.stages.filter((s) => s.completed).map((s) => s.stage));
}

export function buildHistory(rows: StoredRun[]): History {
  const h: History = { tug: [], chair: [], balance: [] };
  const sorted = [...rows].sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  for (const row of sorted) {
    if (row.kind === "tug") {
      const r = row.result as TugResult;
      if (r.outcome !== "refused" && r.totalSec !== null) h.tug.push({ at: row.savedAt, value: r.totalSec });
    } else if (row.kind === "chair") {
      const r = row.result as ChairStandResult;
      if (r.outcome !== "refused" && r.stands !== null) h.chair.push({ at: row.savedAt, value: r.armUse ? 0 : r.stands });
    } else if (row.kind === "balance") {
      const r = row.result as BalanceResult;
      if (r.gatesPassed && r.stages.length) h.balance.push({ at: row.savedAt, value: balanceReached(r) });
    }
  }
  return h;
}

/** Last N points, for the charts. */
export function recent(points: Point[]): Point[] {
  return points.slice(-HISTORY.maxPoints);
}

/** Compare the newest value with the one before it. Null with fewer than two. */
export function trendOf(kind: keyof History, points: Point[]): Trend | null {
  if (points.length < 2) return null;
  const delta = points[points.length - 1].value - points[points.length - 2].value;
  const same = kind === "tug" ? HISTORY.tugSameSec : kind === "chair" ? HISTORY.chairSameStands : 0;
  if (Math.abs(delta) <= same) return "same";
  const higherIsBetter = kind !== "tug";
  return (delta > 0) === higherIsBetter ? "better" : "worse";
}
