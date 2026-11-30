/**
 * GET /api/reminders?lang=en&day=2026-11-29 returns the reminder calendar
 * (lib/reminders.ts). iPhone shows its "Add to Calendar" sheet only for a
 * served text/calendar file, not for one built in the page, and least of all
 * from a home-screen app. The request carries a language and a date: no
 * name, no results. Nothing is logged or stored.
 */
import { buildReminders, parseDay } from "../../../lib/reminders";
import { clientKey, makeRateLimiter } from "../../../lib/reportgen/guard";

export const dynamic = "force-dynamic";

const limited = makeRateLimiter(30, 60_000);

export function GET(req: Request): Response {
  const key = clientKey(req);
  if (key !== null && !limited(key)) return new Response("Too many requests", { status: 429 });
  const url = new URL(req.url);
  const lang = url.searchParams.get("lang");
  const day = parseDay(url.searchParams.get("day"));
  if ((lang !== "en" && lang !== "es") || !day) return new Response("Bad request", { status: 400 });
  return new Response(buildReminders(lang, day), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="upright-reminders.ics"',
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
