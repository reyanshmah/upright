import { describe, expect, it } from "vitest";
import { buildHistory, trendOf } from "../lib/history";
import { buildReminders, dayParam, escapeText, fold, parseDay } from "../lib/reminders";
import { GET } from "../app/api/reminders/route";
import type { StoredRun } from "../lib/store";

const base = { appVersion: "t", configVersion: "t" };
const tug = (id: string, savedAt: string, totalSec: number | null, outcome: "full" | "refused" = "full"): StoredRun => ({
  ...base, id, savedAt, kind: "tug",
  result: { schemaVersion: 1, outcome, totalSec, riskFlag: null, timingErrorSec: 0.03, medianFps: 30, gateLog: [] },
});
const chair = (id: string, savedAt: string, stands: number, armUse = false): StoredRun => ({
  ...base, id, savedAt, kind: "chair",
  result: { schemaVersion: 1, outcome: "full", stands, armUse, belowNorm: null, medianFps: 30, gateLog: [] },
});

describe("progress history", () => {
  it("orders by date, drops refused runs, and scores arm use as 0", () => {
    const h = buildHistory([
      tug("b", "2026-02-01T00:00:00Z", 10.2),
      tug("a", "2026-01-01T00:00:00Z", 13.4),
      tug("x", "2026-03-01T00:00:00Z", null, "refused"),
      chair("c", "2026-01-01T00:00:00Z", 12, true),
    ]);
    expect(h.tug.map((p) => p.value)).toEqual([13.4, 10.2]);
    expect(h.chair.map((p) => p.value)).toEqual([0]);
  });

  it("balance: highest completed position, and runs that failed the camera checks are left out", () => {
    const stage = (n: 1 | 2 | 3 | 4, completed: boolean) => ({ stage: n, heldS: completed ? 10 : 4, completed, stanceVerified: true, sway: null });
    const bal = (id: string, savedAt: string, gatesPassed: boolean): StoredRun => ({
      ...base, id, savedAt, kind: "balance",
      result: { stages: [stage(1, true), stage(2, true), stage(3, false)], tandemHeld10: false, source: "auto", fpsMedian: 30, gatesPassed },
    });
    const h = buildHistory([bal("a", "2026-01-01T00:00:00Z", true), bal("b", "2026-01-02T00:00:00Z", false)]);
    expect(h.balance.map((p) => p.value)).toEqual([2]);
  });

  it("TUG: lower is better, within 1 s is the same; chair: higher is better", () => {
    const p = (...v: number[]) => v.map((value, i) => ({ at: String(i), value }));
    expect(trendOf("tug", p(13, 10))).toBe("better");
    expect(trendOf("tug", p(10, 13))).toBe("worse");
    expect(trendOf("tug", p(10, 10.8))).toBe("same");
    expect(trendOf("chair", p(8, 11))).toBe("better");
    expect(trendOf("chair", p(11, 8))).toBe("worse");
    expect(trendOf("balance", p(2, 3))).toBe("better");
    expect(trendOf("tug", p(10))).toBeNull();
  });
});

describe("calendar reminders", () => {
  const ics = buildReminders("en", new Date(2026, 10, 29, 12), new Date(Date.UTC(2026, 10, 29, 18)));
  it("is a valid-looking calendar with CRLF lines under 75 octets", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(3);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it("sets a re-check in 4 weeks, daily exercises from tomorrow, and a yearly screen", () => {
    expect(ics).toContain("DTSTART:20261227T100000");
    expect(ics).toContain("DTSTART:20261130T100000");
    expect(ics).toContain("RRULE:FREQ=DAILY;COUNT=28");
    expect(ics).toContain("DTSTART:20271129T100000");
  });
  it("uses fixed UIDs so a second download updates instead of duplicating", () => {
    const later = buildReminders("en", new Date(2027, 0, 5, 12), new Date(Date.UTC(2027, 0, 5)));
    const uids = (s: string) => s.match(/UID:[^\r]+/g);
    expect(uids(later)).toEqual(uids(ics));
    const seq = (s: string) => Number(/SEQUENCE:(\d+)/.exec(s)![1]);
    expect(seq(later)).toBeGreaterThan(seq(ics));
  });
  it("carries the disclaimer in both languages", () => {
    expect(ics).toContain("not a diagnosis")
    expect(buildReminders("es")).toContain("no un diagn");
  });
  it("escapes and folds text", () => {
    expect(escapeText("a,b;c\nd\\")).toBe("a\\,b\\;c\\nd\\\\");
    expect(fold("x".repeat(200)).split("\r\n ").every((l) => l.length <= 75)).toBe(true);
  });
  it("parses only real dates", () => {
    expect(parseDay("2026-11-29")?.getDate()).toBe(29);
    for (const bad of ["2026-02-30", "26-11-29", "2026-11-29T00", "1999-01-01", null]) expect(parseDay(bad)).toBeNull();
    expect(dayParam(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("GET /api/reminders", () => {
  it("serves a calendar for a valid language and day", async () => {
    const res = GET(new Request("http://x/api/reminders?lang=es&day=2026-11-29"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain("DTSTART:20261227T100000");
  });
  it("rejects anything else", () => {
    for (const q of ["lang=fr&day=2026-11-29", "lang=en&day=nope", "lang=en", ""]) {
      expect(GET(new Request(`http://x/api/reminders?${q}`)).status).toBe(400);
    }
  });
});
