"use client";

import { useEffect, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { detectLang, setLangPref } from "@/lib/langPref";
import { buildHistory, type History } from "@/lib/history";
import { listRuns } from "@/lib/store";
import { HistoryView } from "@/components/HistoryView";

export default function HistoryPage() {
  const [lang, setLang] = useState<Lang | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  useEffect(() => {
    setLang(detectLang());
    void listRuns().then((rows) => setHistory(buildHistory(rows)));
  }, []);
  if (!lang || !history) return null;
  return (
    <HistoryView
      lang={lang}
      onLang={(l) => {
        setLangPref(l);
        setLang(l);
      }}
      history={history}
    />
  );
}
