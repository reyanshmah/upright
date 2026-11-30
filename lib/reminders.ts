/**
 * Calendar reminders as a plain .ics file (RFC 5545). The phone's own calendar
 * sends the alerts, so Upright needs no account and no push service. The file
 * holds no name and no results. Served by GET /api/reminders (iPhone opens its
 * "Add to Calendar" sheet only for a served file) and built on the phone as an
 * offline fallback. Pure: no DOM.
 */
import type { Lang } from "./i18n";
import { REMINDERS } from "./signal/thresholds";

export interface ReminderText {
  recheck: { title: string; note: string };
  yearly: { title: string; note: string };
  exercise: { title: string; note: string };
}

const TEXT: Record<Lang, ReminderText> = {
  en: {
    recheck: {
      title: "Upright: re-check balance and strength",
      note: "Repeat the Upright screening to see whether your plan is helping. Home screening aid, not a diagnosis; share results with your doctor.",
    },
    yearly: {
      title: "Upright: yearly fall-risk screen",
      note: "The CDC's STEADI program says adults 65 and older should be screened for fall risk at least once a year. Home screening aid, not a diagnosis; share results with your doctor.",
    },
    exercise: {
      title: "Upright: do your exercises",
      note: "Open your Upright plan and do today's exercises. Your plan says to practice on most days of the week. Home screening aid, not a diagnosis; share results with your doctor.",
    },
  },
  es: {
    recheck: {
      title: "Upright: repita el equilibrio y la fuerza",
      note: "Repita la evaluación de Upright para ver si su plan ayuda. Herramienta de detección en casa, no un diagnóstico; comparta los resultados con su médico.",
    },
    yearly: {
      title: "Upright: evaluación anual del riesgo de caídas",
      note: "El programa STEADI de los CDC dice que los adultos de 65 años o más deben evaluarse para el riesgo de caídas al menos una vez al año. Herramienta de detección en casa, no un diagnóstico; comparta los resultados con su médico.",
    },
    exercise: {
      title: "Upright: haga sus ejercicios",
      note: "Abra su plan de Upright y haga los ejercicios de hoy. Su plan dice que practique casi todos los días de la semana. Herramienta de detección en casa, no un diagnóstico; comparta los resultados con su médico.",
    },
  },
};

const pad = (n: number) => String(n).padStart(2, "0");
/** Floating local time, so "10:00" is 10:00 wherever the phone is. */
function local(d: Date, minute = 0): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(REMINDERS.hour)}${pad(minute)}00`;
}
function stamp(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
/** Lines over 75 octets are folded (continuation lines start with one space). */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74;
    if (enc.encode(cur + ch).length > limit) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** A local calendar day, as sent by the phone ("2026-11-29"). Null if malformed or out of range. */
export function parseDay(s: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = new Date(y, mo - 1, d, 12);
  if (day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== d || y < 2024 || y > 2100) return null;
  return day;
}

export function dayParam(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Fixed UIDs: downloading again (after the next screening) updates the same
 * three events instead of adding copies. SEQUENCE grows with time so the newer
 * file wins.
 */
function event(uid: string, now: Date, start: Date, title: string, note: string, rrule?: string): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@upright.app`,
    `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${local(start)}`,
    `DTEND:${local(start, 30)}`,
    ...(rrule ? [`RRULE:${rrule}`] : []),
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(note)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(title)}`,
    `TRIGGER:-PT${REMINDERS.alertMinutes}M`,
    "END:VALARM",
    "END:VEVENT",
  ];
}

/** `day` is the phone's local date of the screening; `now` only stamps the file. */
export function buildReminders(lang: Lang, day: Date = new Date(), now: Date = new Date()): string {
  const t = TEXT[lang];
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Upright//Fall-risk screen//EN",
    "CALSCALE:GREGORIAN",
    ...event("recheck", now, addDays(day, REMINDERS.recheckWeeks * 7), t.recheck.title, t.recheck.note),
    ...event("exercise", now, addDays(day, 1), t.exercise.title, t.exercise.note, `FREQ=DAILY;COUNT=${REMINDERS.exerciseDays}`),
    ...event("yearly", now, addDays(day, REMINDERS.yearlyDays), t.yearly.title, t.yearly.note),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
