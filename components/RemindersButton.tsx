"use client";

import { useState } from "react";
import type { Lang } from "@/lib/i18n";
import { buildReminders, dayParam } from "@/lib/reminders";
import { REMINDERS } from "@/lib/signal/thresholds";
import { Icon } from "./Icon";

const TEXT = {
  en: {
    btn: "Add reminders to my calendar",
    note: `Adds three reminders to this phone's calendar: a re-check in ${REMINDERS.recheckWeeks} weeks, a daily exercise reminder for ${REMINDERS.exerciseDays / 7} weeks, and a yearly screen. Your calendar sends the alerts. Upright only receives the language and today's date, never your name or results. Doing this again updates the same reminders.`,
    offline: "Saved a calendar file. Open it to add the reminders to your calendar.",
  },
  es: {
    btn: "Añadir recordatorios a mi calendario",
    note: `Añade tres recordatorios al calendario de este teléfono: repetir la evaluación en ${REMINDERS.recheckWeeks} semanas, un recordatorio diario de ejercicios durante ${REMINDERS.exerciseDays / 7} semanas y una evaluación anual. El calendario envía los avisos. Upright solo recibe el idioma y la fecha de hoy, nunca su nombre ni sus resultados. Si lo hace otra vez, se actualizan los mismos recordatorios.`,
    offline: "Se guardó un archivo de calendario. Ábralo para añadir los recordatorios a su calendario.",
  },
} as const;

/**
 * Online: a plain link to GET /api/reminders, so the phone's calendar opens
 * the file itself. Offline: the same file built on the phone and saved.
 */
export function RemindersButton({ lang }: { lang: Lang }) {
  const x = TEXT[lang];
  const [offlineSaved, setOfflineSaved] = useState(false);
  const href = `/api/reminders?lang=${lang}&day=${dayParam(new Date())}`;
  const onClick = (e: React.MouseEvent) => {
    if (navigator.onLine !== false) return; // follow the link
    e.preventDefault();
    const url = URL.createObjectURL(new Blob([buildReminders(lang)], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "upright-reminders.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setOfflineSaved(true);
  };
  return (
    <div className="stack-sm">
      <a className="btn btn--secondary family-share" href={href} onClick={onClick} aria-describedby="reminders-note">
        <Icon name="clock" /> <span>{x.btn}</span>
      </a>
      <p className="muted" id="reminders-note">
        {x.note}
      </p>
      {offlineSaved && (
        <p className="note" role="status">
          {x.offline}
        </p>
      )}
    </div>
  );
}
