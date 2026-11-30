import { rescoreSessionFile, type SessionFile } from "../lib/sessionFile";
import { faceRemoved } from "../lib/signal/privacy";
import type { Stage } from "../lib/analysis/balance";

type GoldenTruth =
  | { totalSec: number; tolSec: number }
  | { stands: number; armUse: boolean }
  | { stages: { stage: Stage; heldS: number; completed: boolean }[]; tolSec: number };

/** A session file plus the annotated truth and the consent confirmation. */
export type GoldenFile = SessionFile & {
  golden: {
    /** Written consent confirmed for this recording to be committed. Must be true. */
    consent: boolean;
    truth: GoldenTruth;
    note?: string;
  };
};

/** Returns a list of problems; empty = the golden stream passes. */
export function checkGolden(file: GoldenFile): string[] {
  const problems: string[] = [];
  if (file.golden?.consent !== true) problems.push("consent is not confirmed (golden.consent must be true)");
  if (!faceRemoved(file.stream.frames)) problems.push("face landmarks 0-10 are not removed (run scripts/strip-face.mjs)");
  if (!file.stream.frames.some((frame) => frame.landmarks?.length === 33)) problems.push("no pose frames recorded");
  const truth = file.golden?.truth;
  if (!truth) return [...problems, "annotated truth is missing"];
  if ("tolSec" in truth && (!Number.isFinite(truth.tolSec) || truth.tolSec < 0)) {
    return [...problems, "timing tolerance must be a nonnegative number"];
  }

  const now = rescoreSessionFile(file);
  if (file.kind === "tug" && "totalSec" in truth && "totalSec" in now) {
    const got = now.totalSec;
    if (got === null || !Number.isFinite(truth.totalSec) || Math.abs(got - truth.totalSec) > truth.tolSec) {
      problems.push(`TUG total ${got} s is outside ${truth.totalSec} +/- ${truth.tolSec} s`);
    }
  } else if (file.kind === "chair" && "stands" in truth && "stands" in now) {
    if (now.stands !== truth.stands) problems.push(`chair count ${now.stands} != annotated ${truth.stands}`);
    if (now.armUse !== truth.armUse) problems.push(`arm use ${now.armUse} != annotated ${truth.armUse}`);
  } else if (file.kind === "balance" && "stages" in truth && "stages" in now) {
    if (!truth.stages.length || now.stages.length !== truth.stages.length) {
      problems.push(`balance scored ${now.stages.length} stages, annotated ${truth.stages.length}`);
    }
    truth.stages.forEach((expected, i) => {
      const got = now.stages[i];
      if (expected.stage !== i + 1 || got?.stage !== expected.stage || got.completed !== expected.completed) {
        problems.push(`balance stage ${expected.stage} did not match the annotated position and completion`);
      }
      if (got && (!Number.isFinite(expected.heldS) || Math.abs(got.heldS - expected.heldS) > truth.tolSec)) {
        problems.push(`balance stage ${expected.stage} held ${got.heldS} s, outside ${expected.heldS} +/- ${truth.tolSec} s`);
      }
    });
    // Freeze the measured holds and completion without comparing floating-point sway across browsers.
    const holds = (result: typeof now) => result.stages.map(({ stage, heldS, completed, stanceVerified }) => ({
      stage, heldS, completed, stanceVerified,
    }));
    if (JSON.stringify(holds(file.result)) !== JSON.stringify(holds(now))) {
      problems.push("balance stage results changed from the stored result");
    }
  } else {
    problems.push("truth does not match the test kind");
  }

  // The stored result is the frozen reference: any change must be justified in the commit.
  const stored = file.result as unknown as Record<string, unknown>;
  const fresh = now as unknown as Record<string, unknown>;
  for (const k of ["outcome", "totalSec", "stands", "armUse", "tandemHeld10"]) {
    if (k in stored && JSON.stringify(stored[k]) !== JSON.stringify(fresh[k])) {
      problems.push(`${k} changed: stored ${JSON.stringify(stored[k])} -> now ${JSON.stringify(fresh[k])}`);
    }
  }
  return problems;
}
