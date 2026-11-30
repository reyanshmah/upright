"use client";

import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { recent, trendOf, type History, type Point, type Trend } from "@/lib/history";
import { TUG_RISK_SECONDS } from "@/lib/signal/thresholds";
import { AppShell } from "./AppShell";
import { RemindersButton } from "./RemindersButton";

const T = {
  en: {
    title: "Your progress",
    sub: "Results saved on this phone, newest on the right. Repeating the screening every few weeks shows whether the plan is helping.",
    empty: "No screenings saved on this phone yet. Finish a test and it will appear here.",
    shared: "These results are from this phone only. If more than one person uses it, use Settings > Delete my data between people.",
    tug: "Timed Up and Go",
    tugUnit: "seconds, lower is better",
    chair: "30-Second Chair Stand",
    chairUnit: "stands, higher is better",
    balance: "4-Stage Balance",
    balanceUnit: "highest position held, higher is better",
    latest: "Latest",
    first: "Need two results to compare.",
    trend: { better: "Better than last time", same: "About the same as last time", worse: "Not as good as last time" } as Record<Trend, string>,
    risk: `${TUG_RISK_SECONDS} s or more is the CDC at-risk time`,
    back: "Home",
    showNumbers: "Show the numbers",
    start: "Start a screening",
    remindersTitle: "Reminders",
    s: "s",
    of4: "of 4",
  },
  es: {
    title: "Su progreso",
    sub: "Resultados guardados en este teléfono; el más reciente a la derecha. Repetir la evaluación cada pocas semanas muestra si el plan ayuda.",
    empty: "Todavía no hay evaluaciones guardadas en este teléfono. Termine una prueba y aparecerá aquí.",
    shared: "Estos resultados son solo de este teléfono. Si lo usa más de una persona, use Ajustes > Borrar mis datos entre una persona y otra.",
    tug: "Levántese y Camine (TUG)",
    tugUnit: "segundos, menos es mejor",
    chair: "Levantarse de la silla en 30 segundos",
    chairUnit: "veces, más es mejor",
    balance: "Equilibrio en 4 posiciones",
    balanceUnit: "posición más alta mantenida, más es mejor",
    latest: "Último",
    first: "Se necesitan dos resultados para comparar.",
    trend: { better: "Mejor que la vez anterior", same: "Casi igual que la vez anterior", worse: "Peor que la vez anterior" } as Record<Trend, string>,
    risk: `${TUG_RISK_SECONDS} s o más es el tiempo de riesgo según los CDC`,
    back: "Inicio",
    showNumbers: "Ver los números",
    start: "Empezar una evaluación",
    remindersTitle: "Recordatorios",
    s: "s",
    of4: "de 4",
  },
} as const;

const W = 320;
const H = 110;
const PAD = 14;

/** A small line chart. Decorative: the same numbers are listed as text beside it. */
function Chart({ points, min, max, mark }: { points: Point[]; min: number; max: number; mark?: number }) {
  const span = max - min || 1;
  const x = (i: number) => (points.length === 1 ? W / 2 : PAD + (i * (W - 2 * PAD)) / (points.length - 1));
  const y = (v: number) => H - PAD - ((Math.min(Math.max(v, min), max) - min) / span) * (H - 2 * PAD);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="history-chart" aria-hidden="true" focusable="false">
      {mark !== undefined && <line x1={PAD} x2={W - PAD} y1={y(mark)} y2={y(mark)} stroke="currentColor" strokeDasharray="4 4" opacity="0.5" />}
      {points.length > 1 && <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />}
      {points.map((p, i) => (
        <circle key={p.at} cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 5 : 3.5} fill="currentColor" />
      ))}
    </svg>
  );
}

function Series({
  title,
  unit,
  kind,
  all,
  fmt,
  min,
  max,
  mark,
  markNote,
  lang,
}: {
  title: string;
  unit: string;
  kind: keyof History;
  all: Point[];
  fmt: (v: number) => string;
  min: number;
  max: number;
  mark?: number;
  markNote?: string;
  lang: Lang;
}) {
  const x = T[lang];
  if (!all.length) return null;
  const pts = recent(all);
  const trend = trendOf(kind, all);
  const last = all[all.length - 1];
  return (
    <section className="card stack-sm" aria-labelledby={`h-${kind}`}>
      <h2 className="h2" id={`h-${kind}`}>
        {title}
      </h2>
      <p className="muted">{unit}</p>
      <p>
        <b>{x.latest}: {fmt(last.value)}</b> · {new Date(last.at).toLocaleDateString(lang === "es" ? "es" : "en-US")}
      </p>
      <Chart points={pts} min={min} max={max} mark={mark} />
      {markNote && <p className="muted small">{markNote}</p>}
      <p role="status">{trend ? x.trend[trend] : x.first}</p>
      <details className="sr-skip">
        <summary>{x.showNumbers}</summary>
        <ol className="history-list">
          {[...pts].reverse().map((p) => (
            <li key={p.at}>
              {new Date(p.at).toLocaleDateString(lang === "es" ? "es" : "en-US")}: {fmt(p.value)}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

export function HistoryView({ lang, onLang, history }: { lang: Lang; onLang: (l: Lang) => void; history: History }) {
  const x = T[lang];
  const none = !history.tug.length && !history.chair.length && !history.balance.length;
  const chairMax = Math.max(15, ...history.chair.map((p) => p.value));
  const tugMax = Math.max(TUG_RISK_SECONDS + 4, ...history.tug.map((p) => p.value));
  return (
    <AppShell
      lang={lang}
      onLang={onLang}
      pinned={
        <Link className="btn btn--primary" href="/start">
          {x.start}
        </Link>
      }
    >
      <h1 className="h1">{x.title}</h1>
      {none ? (
        <p className="lead">{x.empty}</p>
      ) : (
        <>
          <p className="lead">{x.sub}</p>
          <Series lang={lang} kind="tug" title={x.tug} unit={x.tugUnit} all={history.tug} fmt={(v) => `${v.toFixed(1)} ${x.s}`} min={0} max={tugMax} mark={TUG_RISK_SECONDS} markNote={x.risk} />
          <Series lang={lang} kind="chair" title={x.chair} unit={x.chairUnit} all={history.chair} fmt={(v) => String(v)} min={0} max={chairMax} />
          <Series lang={lang} kind="balance" title={x.balance} unit={x.balanceUnit} all={history.balance} fmt={(v) => `${v} ${x.of4}`} min={0} max={4} />
          <h2 className="h2">{x.remindersTitle}</h2>
          <RemindersButton lang={lang} />
          <p className="muted">{x.shared}</p>
          <Link href="/" className="btn btn--secondary">
            {x.back}
          </Link>
        </>
      )}
    </AppShell>
  );
}
